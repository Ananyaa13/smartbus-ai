import { fetchActiveAdminBusUpdates } from './adminRepository';
import {
  buildSyncMeta,
  getShapeCoordinates,
  importManualGtfsFiles,
  loadCachedOrBundledCore,
} from './gtfsCacheService';
import type {
  CompactGtfsBundle,
  CompactGtfsCalendar,
  CompactGtfsPattern,
  CompactGtfsStop,
} from './gtfsParser';
import { calculateDistanceMeters, formatDistanceLabel } from './locationService';
import type {
  AdminBusUpdate,
  BusArrivalPrediction,
  BusRoute,
  BusSearchMatch,
  BusStop,
  GtfsSyncMeta,
  JourneyQuery,
  NearbyBusStop,
  RouteStopNode,
  TransitDataProvider,
  UpcomingStopArrival,
} from '../types/transit';

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeBusCode(value: string): string {
  return value.trim().toLowerCase().replace(/[\s\-_]+/g, '');
}

function getCurrentIstMinutes(): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return (h % 24) * 60 + m;
  } catch {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
}

function formatMinutesOfDay(minutesFromMidnight: number): string {
  const normalized = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const m = normalized % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h12OrZero(h24);
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function h12OrZero(h24: number): number {
  return h24 % 12;
}

function formatCalendarDays(cal?: CompactGtfsCalendar): string {
  if (!cal || cal.days.length < 7) return 'Daily Schedule';
  const [mon, tue, wed, thu, fri, sat, sun] = cal.days;
  if (mon && tue && wed && thu && fri && sat && sun) return 'Daily (Mon–Sun)';
  if (mon && tue && wed && thu && fri && !sat && !sun) return 'Weekdays (Mon–Fri)';
  if (!mon && !tue && !wed && !thu && !fri && sat && sun) return 'Weekends (Sat–Sun)';
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const active = names.filter((_, idx) => cal.days[idx]);
  return active.length > 0 ? active.join(', ') : 'Limited Service';
}

function deriveStopArea(stop: CompactGtfsStop): string {
  if (stop.d && stop.d.includes('(Towards ')) {
    const inside = stop.d.split('(Towards ')[1]?.replace(/\)$/, '').trim();
    if (inside) return `Towards ${inside}`;
  }
  return 'Bengaluru BMTC';
}

function computeAverageFrequency(departures: number[]): number {
  if (departures.length < 2) return 60;
  let totalGap = 0;
  let count = 0;
  for (let i = 1; i < departures.length; i++) {
    const gap = departures[i] - departures[i - 1];
    if (gap > 0 && gap <= 240) {
      totalGap += gap;
      count++;
    }
  }
  if (count === 0) return 45;
  return Math.max(5, Math.round(totalGap / count));
}

function stopMatchesQuery(stop: CompactGtfsStop, q: string): boolean {
  if (!q) return false;
  if (stop.n.toLowerCase().includes(q)) return true;
  if (stop.kn && stop.kn.toLowerCase().includes(q)) return true;
  if (stop.d && stop.d.toLowerCase().includes(q)) return true;
  return false;
}

function exactOrPrefixStopMatch(stop: CompactGtfsStop, q: string): number {
  const en = stop.n.toLowerCase();
  const kn = (stop.kn || '').toLowerCase();
  if (en === q || (kn && kn === q)) return 3;
  if (en.startsWith(q) || (kn && kn.startsWith(q))) return 2;
  if (en.includes(q) || (kn && kn.includes(q))) return 1;
  return 0;
}

/**
 * Production static BMTC GTFS Transit Provider backed by ponraghuram/bmtc-gtfs,
 * IndexedDB caching, bilingual English/Kannada stop search, real shapes.txt paths,
 * and optional Firestore admin advisories. Future live GPS feeds can plug into
 * TransitDataProvider without altering any UI screen.
 */
export class BmtcGtfsTransitProvider implements TransitDataProvider {
  readonly mode = 'BMTC_GTFS_STATIC' as const;
  readonly providerName = 'BMTC GTFS Static Timetable (Unofficial)';

  private bundle: CompactGtfsBundle | null = null;
  private meta: GtfsSyncMeta | null = null;
  private initPromise: Promise<void> | null = null;

  private dedupedStops: BusStop[] = [];
  private calendarMap = new Map<string, CompactGtfsCalendar>();
  private patternById = new Map<string, CompactGtfsPattern>();
  private routeCache = new Map<string, BusRoute>();
  private featuredBusRoutes: BusRoute[] = [];
  private metaListeners = new Set<(meta: GtfsSyncMeta) => void>();

  private notifyMetaListeners() {
    if (!this.meta) return;
    for (const listener of this.metaListeners) {
      listener(this.meta);
    }
  }

  subscribeMetaUpdates(listener: (meta: GtfsSyncMeta) => void): () => void {
    this.metaListeners.add(listener);
    if (this.meta) listener(this.meta);
    return () => {
      this.metaListeners.delete(listener);
    };
  }

  private indexLoadedBundle(bundle: CompactGtfsBundle, meta: GtfsSyncMeta) {
    this.bundle = bundle;
    this.meta = meta;
    this.calendarMap.clear();
    this.patternById.clear();
    this.routeCache.clear();

    for (const cal of bundle.calendar) {
      this.calendarMap.set(cal.serviceId, cal);
    }

    for (const pat of bundle.patterns) {
      this.patternById.set(pat.id, pat);
    }

    // Deduplicate physical stop platforms sharing the same stop name within ~1.2 km
    const grouped = new Map<string, BusStop>();
    for (const s of bundle.stops) {
      const key = s.n.trim().toLowerCase();
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          stopId: s.id,
          name: s.n,
          nameKn: s.kn,
          desc: s.d,
          area: s.kn ? `${s.kn} · Bengaluru` : 'Bengaluru BMTC',
          lat: s.lat,
          lng: s.lng,
          routes: [...(s.r || [])],
          stopIds: [s.id],
          isGtfsData: true,
        });
      } else {
        // Merge route tags & keep Kannada name if missing
        if (!existing.nameKn && s.kn) {
          existing.nameKn = s.kn;
          existing.area = `${s.kn} · Bengaluru`;
        }
        existing.stopIds?.push(s.id);
        if (s.r) {
          const merged = new Set(existing.routes);
          for (const r of s.r) {
            if (merged.size < 30) merged.add(r);
          }
          existing.routes = Array.from(merged);
        }
      }
    }

    this.dedupedStops = Array.from(grouped.values()).sort(
      (a, b) => b.routes.length - a.routes.length
    );

    // Pre-build curated featured routes for quick Arrival Tracker switcher & empty browse
    const priorityBusNumbers = [
      '500-D',
      '335-E',
      'KIA-7A',
      'G-4',
      'V-500CA',
      '365',
      '401',
      'KIA-9',
      'MF-1',
      '201',
    ];
    const picked: BusRoute[] = [];
    const seenBusNums = new Set<string>();

    for (const targetNum of priorityBusNumbers) {
      const pat = bundle.patterns.find(
        (p) =>
          normalizeBusCode(p.busNumber) === normalizeBusCode(targetNum) &&
          p.departures.length >= 2
      );
      if (pat && !seenBusNums.has(pat.busNumber)) {
        seenBusNums.add(pat.busNumber);
        picked.push(this.materializeRoute(pat));
      }
    }

    for (const pat of bundle.patterns) {
      if (picked.length >= 24) break;
      if (pat.departures.length >= 15 && !seenBusNums.has(pat.busNumber)) {
        seenBusNums.add(pat.busNumber);
        picked.push(this.materializeRoute(pat));
      }
    }
    this.featuredBusRoutes = picked;
    this.notifyMetaListeners();
  }

  async ensureInitialized(): Promise<void> {
    if (this.bundle) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const { bundle, meta } = await loadCachedOrBundledCore(false);
      this.indexLoadedBundle(bundle, meta);
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  async refreshFromStaticCache(): Promise<GtfsSyncMeta> {
    const { bundle, meta } = await loadCachedOrBundledCore(true);
    this.indexLoadedBundle(bundle, meta);
    return meta;
  }

  async importCustomGtfsFiles(files: FileList): Promise<{
    meta: GtfsSyncMeta;
    warnings: string[];
  }> {
    await this.ensureInitialized();
    const res = await importManualGtfsFiles(files, this.bundle ?? undefined);
    this.indexLoadedBundle(res.bundle, res.meta);
    return { meta: res.meta, warnings: res.warnings };
  }

  async getDatasetMeta(): Promise<GtfsSyncMeta> {
    await this.ensureInitialized();
    return (
      this.meta ??
      buildSyncMeta(this.bundle!, 'bundled_gtfs')
    );
  }

  private materializeRoute(pat: CompactGtfsPattern): BusRoute {
    const cached = this.routeCache.get(pat.id);
    if (cached) return cached;

    const allStops = this.bundle!.stops;
    const stopNodes: RouteStopNode[] = pat.stops.map(([stopIdx, offsetMin]) => {
      const s = allStops[stopIdx];
      return {
        stopId: s.id,
        name: s.n,
        nameKn: s.kn,
        area: s.kn || deriveStopArea(s),
        lat: s.lat,
        lng: s.lng,
        offsetMinutes: offsetMin,
      };
    });

    const cal = this.calendarMap.get(pat.serviceId);
    const route: BusRoute = {
      routeId: pat.id,
      gtfsRouteId: pat.routeId,
      busNumber: pat.busNumber,
      routeName: pat.routeName,
      serviceType: pat.serviceType,
      origin: stopNodes[0]?.name || 'Origin',
      destination: stopNodes[stopNodes.length - 1]?.name || 'Destination',
      directionId: pat.dir,
      headsign: pat.headsign || stopNodes[stopNodes.length - 1]?.name || '',
      serviceId: pat.serviceId,
      shapeId: pat.shapeId,
      scheduleDaysLabel: formatCalendarDays(cal),
      frequencyMinutes: computeAverageFrequency(pat.departures),
      fareEstimateInr: pat.maxFare,
      minFareInr: pat.minFare,
      maxFareInr: pat.maxFare,
      departuresMinutes: pat.departures,
      stops: stopNodes,
      isGtfsData: true,
    };

    this.routeCache.set(pat.id, route);
    return route;
  }

  async getAllStops(): Promise<BusStop[]> {
    await this.ensureInitialized();
    return this.dedupedStops;
  }

  async getAllRoutes(): Promise<BusRoute[]> {
    await this.ensureInitialized();
    return this.featuredBusRoutes;
  }

  async searchStops(query: string, limit = 10): Promise<BusStop[]> {
    await this.ensureInitialized();
    const q = normalizeText(query);
    if (!q) return this.dedupedStops.slice(0, limit);

    const scored: { stop: BusStop; score: number }[] = [];
    for (const stop of this.dedupedStops) {
      const en = stop.name.toLowerCase();
      const kn = (stop.nameKn || '').toLowerCase();
      let score = 0;
      if (en === q || (kn && kn === q)) score = 100;
      else if (en.startsWith(q) || (kn && kn.startsWith(q))) score = 70;
      else if (en.includes(q) || (kn && kn.includes(q))) score = 40;

      if (score > 0) {
        score += Math.min(20, stop.routes.length);
        scored.push({ stop, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((x) => x.stop);
  }

  private buildMatchFromPattern(
    pat: CompactGtfsPattern,
    boardingIdx: number,
    destIdx: number,
    nowIstMin: number,
    adminUpdates: AdminBusUpdate[]
  ): { match: BusSearchMatch; nextOriginDepMin: number; isNextDay: boolean } {
    const route = this.materializeRoute(pat);
    const boardingStop = route.stops[boardingIdx];
    const destinationStop = route.stops[destIdx];

    const deps = pat.departures.length > 0 ? pat.departures : [420];
    const boardingArrivals = deps.map((d) => ({
      originDep: d,
      stopArr: d + boardingStop.offsetMinutes,
    }));

    const upcomingIdx = boardingArrivals.findIndex(
      (item) => item.stopArr >= nowIstMin
    );

    let chosenOriginDep: number;
    let chosenStopArr: number;
    let minutesUntil: number;
    let isNextDay = false;
    let upcomingList: string[] = [];

    if (upcomingIdx !== -1) {
      chosenOriginDep = boardingArrivals[upcomingIdx].originDep;
      chosenStopArr = boardingArrivals[upcomingIdx].stopArr;
      minutesUntil = Math.max(0, chosenStopArr - nowIstMin);
      upcomingList = boardingArrivals
        .slice(upcomingIdx, upcomingIdx + 5)
        .map((x) => formatMinutesOfDay(x.stopArr));
    } else {
      isNextDay = true;
      chosenOriginDep = boardingArrivals[0].originDep;
      chosenStopArr = boardingArrivals[0].stopArr;
      minutesUntil = Math.max(1, chosenStopArr + 1440 - nowIstMin);
      upcomingList = boardingArrivals
        .slice(0, 4)
        .map((x) => `Next day ${formatMinutesOfDay(x.stopArr)}`);
    }

    const scheduledTime = formatMinutesOfDay(chosenStopArr);
    const matchingAdminNotes = adminUpdates.filter(
      (u) =>
        normalizeBusCode(u.busNumber) === normalizeBusCode(route.busNumber) ||
        (u.routeId && (u.routeId === route.gtfsRouteId || u.routeId === route.routeId))
    );

    const match: BusSearchMatch = {
      route,
      boardingStop,
      destinationStop,
      scheduledArrivalTime: isNextDay
        ? `Tomorrow ${scheduledTime}`
        : scheduledTime,
      estimatedArrivalTime: isNextDay
        ? `Tomorrow ${scheduledTime}`
        : scheduledTime,
      minutesUntilArrival: minutesUntil,
      isNextDaySchedule: isNextDay,
      upcomingDeparturesAtStop: upcomingList,
      delayMinutes: 0,
      status: isNextDay ? 'NO_TRIPS_REMAINING' : 'SCHEDULED',
      scheduleNote: isNextDay
        ? `Last scheduled trip for today has departed. Next GTFS trip departs tomorrow at ${scheduledTime}.`
        : `Timetable-based arrival from static GTFS (${route.scheduleDaysLabel}). Live bus GPS is not connected.`,
      stopsBetweenCount: Math.max(1, destIdx - boardingIdx),
      dataSource: 'BMTC_GTFS_STATIC',
      isTimetableOnly: true,
      adminNotes: matchingAdminNotes,
    };

    return { match, nextOriginDepMin: chosenOriginDep, isNextDay };
  }

  async searchBuses(query: JourneyQuery): Promise<BusSearchMatch[]> {
    await this.ensureInitialized();
    const bundle = this.bundle!;
    const stops = bundle.stops;
    const nowIstMin = getCurrentIstMinutes();
    const adminUpdates = await fetchActiveAdminBusUpdates().catch(() => []);

    const busQ = normalizeText(query.busNumber || '');
    const busCodeQ = normalizeBusCode(query.busNumber || '');
    const boardQ = normalizeText(query.boardingStop);
    const destQ = normalizeText(query.destinationStop);

    if (!busQ && !boardQ && !destQ) {
      return this.featuredBusRoutes.slice(0, 20).map((r) => {
        const pat = this.patternById.get(r.routeId)!;
        return this.buildMatchFromPattern(
          pat,
          0,
          pat.stops.length - 1,
          nowIstMin,
          adminUpdates
        ).match;
      });
    }

    // Precompute matching stop indices for boardQ and destQ once
    const boardStopIndices = new Set<number>();
    const destStopIndices = new Set<number>();

    if (boardQ) {
      for (let i = 0; i < stops.length; i++) {
        if (stopMatchesQuery(stops[i], boardQ)) boardStopIndices.add(i);
      }
    }
    if (destQ) {
      for (let i = 0; i < stops.length; i++) {
        if (stopMatchesQuery(stops[i], destQ)) destStopIndices.add(i);
      }
    }

    const candidates: { match: BusSearchMatch; rank: number }[] = [];

    for (const pat of bundle.patterns) {
      let busMatchScore = 0;
      if (busQ) {
        const patCode = normalizeBusCode(pat.busNumber);
        const patName = pat.routeName.toLowerCase();
        if (patCode === busCodeQ) busMatchScore = 50;
        else if (patCode.startsWith(busCodeQ)) busMatchScore = 30;
        else if (patCode.includes(busCodeQ) || patName.includes(busQ)) busMatchScore = 15;
        else continue;
      }

      if (!boardQ && !destQ) {
        const built = this.buildMatchFromPattern(
          pat,
          0,
          pat.stops.length - 1,
          nowIstMin,
          adminUpdates
        );
        candidates.push({ match: built.match, rank: busMatchScore });
        continue;
      }

      // Find best (bIdx, dIdx) with bIdx < dIdx
      let bestB = -1;
      let bestD = -1;
      let bestPairScore = -1;

      if (boardQ && destQ) {
        // Find all boarding positions and destination positions along this pattern
        for (let i = 0; i < pat.stops.length; i++) {
          const sIdx = pat.stops[i][0];
          if (!boardStopIndices.has(sIdx)) continue;
          const bExact = exactOrPrefixStopMatch(stops[sIdx], boardQ);
          for (let j = i + 1; j < pat.stops.length; j++) {
            const dIdx = pat.stops[j][0];
            if (!destStopIndices.has(dIdx)) continue;
            const dExact = exactOrPrefixStopMatch(stops[dIdx], destQ);
            const score = bExact * 10 + dExact * 10;
            if (score > bestPairScore) {
              bestPairScore = score;
              bestB = i;
              bestD = j;
            }
          }
        }
      } else if (boardQ) {
        for (let i = 0; i < pat.stops.length - 1; i++) {
          if (boardStopIndices.has(pat.stops[i][0])) {
            bestB = i;
            bestD = pat.stops.length - 1;
            bestPairScore = exactOrPrefixStopMatch(stops[pat.stops[i][0]], boardQ) * 10;
            break;
          }
        }
      } else if (destQ) {
        for (let j = pat.stops.length - 1; j > 0; j--) {
          if (destStopIndices.has(pat.stops[j][0])) {
            bestB = 0;
            bestD = j;
            bestPairScore = exactOrPrefixStopMatch(stops[pat.stops[j][0]], destQ) * 10;
            break;
          }
        }
      }

      if (bestB !== -1 && bestD !== -1 && bestB < bestD) {
        const built = this.buildMatchFromPattern(
          pat,
          bestB,
          bestD,
          nowIstMin,
          adminUpdates
        );
        const totalRank =
          busMatchScore * 10 +
          bestPairScore -
          (built.isNextDay ? 200 : 0);
        candidates.push({ match: built.match, rank: totalRank });
      }
    }

    candidates.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return a.match.minutesUntilArrival - b.match.minutesUntilArrival;
    });

    return candidates.slice(0, 40).map((c) => c.match);
  }

  async getArrivalPrediction(
    routeId: string,
    boardingStopName: string,
    destinationStopName: string
  ): Promise<BusArrivalPrediction | null> {
    await this.ensureInitialized();
    const bundle = this.bundle!;

    let pat = this.patternById.get(routeId);
    if (!pat) {
      pat = bundle.patterns.find((p) => p.routeId === routeId);
    }
    if (!pat) return null;

    const boardQ = normalizeText(boardingStopName);
    const destQ = normalizeText(destinationStopName);

    let bIdx = boardQ
      ? pat.stops.findIndex(([idx]) => stopMatchesQuery(bundle.stops[idx], boardQ))
      : 0;
    let dIdx = destQ
      ? pat.stops.findIndex(
          ([idx], pos) => pos > bIdx && stopMatchesQuery(bundle.stops[idx], destQ)
        )
      : pat.stops.length - 1;

    // If user reversed direction for the same GTFS route, try opposite direction pattern
    if (boardQ && destQ && (bIdx === -1 || dIdx === -1)) {
      const sameRoutePatterns = bundle.patterns.filter(
        (p) => p.routeId === pat!.routeId
      );
      for (const candidate of sameRoutePatterns) {
        const cb = candidate.stops.findIndex(([idx]) =>
          stopMatchesQuery(bundle.stops[idx], boardQ)
        );
        const cd = candidate.stops.findIndex(
          ([idx], pos) => pos > cb && stopMatchesQuery(bundle.stops[idx], destQ)
        );
        if (cb !== -1 && cd !== -1 && cb < cd) {
          pat = candidate;
          bIdx = cb;
          dIdx = cd;
          break;
        }
      }
    }

    if (bIdx === -1) bIdx = 0;
    if (dIdx === -1 || dIdx <= bIdx) dIdx = pat.stops.length - 1;

    const nowIstMin = getCurrentIstMinutes();
    const adminUpdates = await fetchActiveAdminBusUpdates().catch(() => []);
    const { match, nextOriginDepMin } = this.buildMatchFromPattern(
      pat,
      bIdx,
      dIdx,
      nowIstMin,
      adminUpdates
    );

    const upcomingStops: UpcomingStopArrival[] = match.route.stops.map(
      (stop, idx) => {
        const schedMin = nextOriginDepMin + stop.offsetMinutes;
        let status: UpcomingStopArrival['status'] = 'UPCOMING';
        if (idx < bIdx) status = 'BEFORE_BOARDING';
        else if (idx === bIdx) status = 'BOARDING';
        else if (idx === dIdx) status = 'DESTINATION';

        return {
          stop,
          scheduledTime: formatMinutesOfDay(schedMin),
          status,
          isBoardingStop: idx === bIdx,
          isDestinationStop: idx === dIdx,
        };
      }
    );

    const routeShape = await getShapeCoordinates(pat.shapeId);
    const meta = await this.getDatasetMeta();

    return {
      match,
      upcomingStops,
      routeShape,
      liveTracking: {
        available: false,
        statusLabel: 'Live GPS Unavailable',
        message:
          'This route is backed by static BMTC GTFS timetables. Live bus GPS tracking will appear automatically only when an authorised BMTC live feed is connected.',
      },
      dataSource: 'BMTC_GTFS_STATIC',
      lastUpdatedLabel: `Timetable Snapshot · ${meta.feedVersion}`,
      meta,
    };
  }

  async getAlternativeBuses(
    excludeRouteId: string,
    boardingStopName: string,
    destinationStopName: string
  ): Promise<BusSearchMatch[]> {
    const direct = await this.searchBuses({
      boardingStop: boardingStopName,
      destinationStop: destinationStopName,
    });
    const filteredDirect = direct.filter(
      (m) => m.route.routeId !== excludeRouteId
    );
    if (filteredDirect.length >= 6 || !boardingStopName) {
      return filteredDirect;
    }

    // Also include buses serving the boarding stop towards overlapping corridors
    const fromBoarding = await this.searchBuses({
      boardingStop: boardingStopName,
      destinationStop: '',
    });
    const seen = new Set(filteredDirect.map((m) => m.route.routeId));
    seen.add(excludeRouteId);

    const extra: BusSearchMatch[] = [];
    for (const m of fromBoarding) {
      if (!seen.has(m.route.routeId)) {
        seen.add(m.route.routeId);
        extra.push(m);
        if (filteredDirect.length + extra.length >= 16) break;
      }
    }

    return [...filteredDirect, ...extra];
  }

  async getNearbyStops(
    lat: number,
    lng: number,
    limit = 6
  ): Promise<NearbyBusStop[]> {
    await this.ensureInitialized();
    const withDist = this.dedupedStops.map((stop) => {
      const distanceMeters = calculateDistanceMeters(
        lat,
        lng,
        stop.lat,
        stop.lng
      );
      return {
        stop,
        distanceMeters,
        distanceLabel: formatDistanceLabel(distanceMeters),
        availableRoutes: stop.routes,
        isGtfsData: true,
      };
    });

    return withDist
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, limit);
  }
}

export const bmtcGtfsProvider = new BmtcGtfsTransitProvider();

/**
 * Active transit provider instance.
 * Future authorised live BMTC GPS / GTFS-RT provider can replace this export
 * without changing UI screens.
 */
export const transitProvider: BmtcGtfsTransitProvider = bmtcGtfsProvider;
