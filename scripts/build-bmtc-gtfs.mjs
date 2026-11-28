import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const SOURCE_DIR = process.argv[2] || '/tmp/bmtc-gtfs-unzipped';
const OUT_DIR = path.resolve(process.cwd(), 'public/data');

function parseCSVLine(line) {
  const res = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (c === ',' && !inQ) {
      res.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  res.push(cur);
  return res;
}

function readSmallCSV(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/);
  const headers = parseCSVLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const vals = parseCSVLine(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (vals[j] ?? '').trim();
    }
    rows.push(obj);
  }
  return rows;
}

function parseGtfsTimeToMinutes(timeStr) {
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = parts[2] ? Number(parts[2]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
  return Math.round(h * 60 + m + s / 60);
}

// Ramer-Douglas-Peucker polyline simplification in WGS84 degrees
function sqDistToSegment(p, a, b) {
  let x = a[0];
  let y = a[1];
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyPolyline(points, epsilon = 0.00025) {
  if (points.length <= 2) return points;
  const sqEps = epsilon * epsilon;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxSqDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const sqDist = sqDistToSegment(points[i], points[first], points[last]);
      if (sqDist > maxSqDist) {
        maxSqDist = sqDist;
        index = i;
      }
    }
    if (maxSqDist > sqEps && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const out = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      out.push([
        Math.round(points[i][0] * 100000) / 100000,
        Math.round(points[i][1] * 100000) / 100000,
      ]);
    }
  }
  return out;
}

function inferServiceType(busNumber, maxFare) {
  const upper = busNumber.toUpperCase();
  if (upper.startsWith('KIA') || upper.startsWith('BIAS')) return 'Vayu Vajra Airport';
  if (upper.startsWith('V-') || upper.startsWith('AC') || upper.includes('VOLVO') || maxFare >= 50) {
    return 'AC Vajra';
  }
  if (upper.startsWith('MF-') || upper.includes('METRO')) return 'Metro Feeder';
  return 'BMTC Ordinary / Express';
}

async function main() {
  console.log(`Reading GTFS files from ${SOURCE_DIR}...`);
  if (!fs.existsSync(path.join(SOURCE_DIR, 'routes.txt'))) {
    throw new Error(`GTFS files not found in ${SOURCE_DIR}`);
  }

  const feedInfoRows = readSmallCSV(path.join(SOURCE_DIR, 'feed_info.txt'));
  const agencyRows = readSmallCSV(path.join(SOURCE_DIR, 'agency.txt'));
  const calendarRows = readSmallCSV(path.join(SOURCE_DIR, 'calendar.txt'));
  const calendarDateRows = readSmallCSV(path.join(SOURCE_DIR, 'calendar_dates.txt'));
  const routeRows = readSmallCSV(path.join(SOURCE_DIR, 'routes.txt'));
  const stopRows = readSmallCSV(path.join(SOURCE_DIR, 'stops.txt'));
  const translationRows = readSmallCSV(path.join(SOURCE_DIR, 'translations.txt'));
  const tripRows = readSmallCSV(path.join(SOURCE_DIR, 'trips.txt'));
  const fareAttrRows = readSmallCSV(path.join(SOURCE_DIR, 'fare_attributes.txt'));

  // Map Kannada translations for stops.stop_name
  const stopKnMap = new Map();
  for (const t of translationRows) {
    if (t.table_name === 'stops' && t.field_name === 'stop_name' && t.language === 'kn' && t.record_id) {
      // Strip "(ಟುವರ್ಡ್ಸ್ ...)" direction suffix if present for clean search + display, while preserving full if helpful
      stopKnMap.set(t.record_id, t.translation);
    }
  }

  // Fare prices lookup
  const farePriceMap = new Map();
  for (const fa of fareAttrRows) {
    const price = Number(fa.price);
    if (fa.fare_id && Number.isFinite(price)) {
      farePriceMap.set(fa.fare_id, price);
    }
  }

  // Stream fare_rules.txt to compute [minFare, maxFare] per route_id
  const routeFares = new Map();
  const fareRulesPath = path.join(SOURCE_DIR, 'fare_rules.txt');
  if (fs.existsSync(fareRulesPath)) {
    const rl = readline.createInterface({
      input: fs.createReadStream(fareRulesPath),
      crlfDelay: Infinity,
    });
    let headers = null;
    let idxFare = 0;
    let idxRoute = 1;
    for await (const line of rl) {
      if (!line) continue;
      const v = parseCSVLine(line);
      if (!headers) {
        headers = v.map((h) => h.trim());
        idxFare = headers.indexOf('fare_id');
        idxRoute = headers.indexOf('route_id');
        continue;
      }
      const fareId = v[idxFare];
      const routeId = v[idxRoute];
      const price = farePriceMap.get(fareId);
      if (routeId && price !== undefined) {
        const cur = routeFares.get(routeId);
        if (!cur) {
          routeFares.set(routeId, [price, price]);
        } else {
          if (price < cur[0]) cur[0] = price;
          if (price > cur[1]) cur[1] = price;
        }
      }
    }
  }

  // Index stops
  const stops = [];
  const stopIdToIndex = new Map();
  for (const s of stopRows) {
    const lat = Number(s.stop_lat);
    const lng = Number(s.stop_lon);
    if (!s.stop_id || !s.stop_name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const knFull = stopKnMap.get(s.stop_id) || '';
    // Clean Kannada stop name without "(ಟುವರ್ಡ್ಸ್ ...)" if available
    const knClean = knFull ? knFull.split('(')[0].trim() : '';
    const idx = stops.length;
    stopIdToIndex.set(s.stop_id, idx);
    stops.push({
      id: s.stop_id,
      n: s.stop_name,
      d: s.stop_desc || '',
      kn: knClean || undefined,
      lat: Math.round(lat * 100000) / 100000,
      lng: Math.round(lng * 100000) / 100000,
    });
  }

  // Index routes
  const routeMetaMap = new Map();
  for (const r of routeRows) {
    if (!r.route_id) continue;
    routeMetaMap.set(r.route_id, r);
  }

  // Index trips
  const tripMetaMap = new Map();
  for (const t of tripRows) {
    if (!t.trip_id || !t.route_id) continue;
    tripMetaMap.set(t.trip_id, t);
  }

  // Stream stop_times.txt
  console.log('Streaming stop_times.txt...');
  const tripStopEntries = new Map();
  const stopTimesPath = path.join(SOURCE_DIR, 'stop_times.txt');
  {
    const rl = readline.createInterface({
      input: fs.createReadStream(stopTimesPath),
      crlfDelay: Infinity,
    });
    let headers = null;
    let idxTrip = 0;
    let idxArr = 1;
    let idxStop = 3;
    let idxSeq = 4;
    for await (const line of rl) {
      if (!line) continue;
      const v = parseCSVLine(line);
      if (!headers) {
        headers = v.map((h) => h.trim());
        idxTrip = headers.indexOf('trip_id');
        idxArr = headers.indexOf('arrival_time');
        idxStop = headers.indexOf('stop_id');
        idxSeq = headers.indexOf('stop_sequence');
        continue;
      }
      const tripId = v[idxTrip];
      const stopId = v[idxStop];
      const stopIdx = stopIdToIndex.get(stopId);
      const min = parseGtfsTimeToMinutes(v[idxArr] || '');
      const seq = Number(v[idxSeq]);
      if (!tripId || stopIdx === undefined || min === null || !Number.isFinite(seq)) continue;
      let list = tripStopEntries.get(tripId);
      if (!list) {
        list = [];
        tripStopEntries.set(tripId, list);
      }
      list.push([seq, stopIdx, min]);
    }
  }

  // Group trips into canonical patterns: key = routeId|dir|stopSig
  console.log('Grouping trips into route-direction timetable patterns...');
  const patternMap = new Map();
  let totalValidTrips = 0;

  for (const [tripId, list] of tripStopEntries.entries()) {
    const trip = tripMetaMap.get(tripId);
    if (!trip) continue;
    const route = routeMetaMap.get(trip.route_id);
    if (!route) continue;
    if (list.length < 2) continue;

    list.sort((a, b) => a[0] - b[0]);
    const startMin = list[0][2];
    const sig = list.map((x) => x[1]).join(',');
    const dir = trip.direction_id || '0';
    const key = `${trip.route_id}|${dir}|${sig}`;

    let pat = patternMap.get(key);
    if (!pat) {
      const stopNodes = list.map((x) => [x[1], Math.max(0, x[2] - startMin)]);
      const fareRange = routeFares.get(trip.route_id) || [10, 30];
      pat = {
        id: `${trip.route_id}_${dir}_${patternMap.size}`,
        routeId: trip.route_id,
        busNumber: route.route_short_name || trip.route_id,
        routeName: route.route_long_name || route.route_short_name || trip.route_id,
        dir,
        headsign: trip.trip_headsign || '',
        serviceId: trip.service_id || '1',
        shapeId: trip.shape_id || '',
        minFare: fareRange[0],
        maxFare: fareRange[1],
        serviceType: inferServiceType(route.route_short_name || '', fareRange[1]),
        stops: stopNodes,
        departures: [],
      };
      patternMap.set(key, pat);
    }
    pat.departures.push(startMin);
    totalValidTrips++;
  }

  // Deduplicate/sort departures and track used shapeIds & route associations per stop
  const stopRoutes = Array.from({ length: stops.length }, () => new Set());
  const usedShapeIds = new Set();
  const patterns = [];

  for (const pat of patternMap.values()) {
    pat.departures = Array.from(new Set(pat.departures)).sort((a, b) => a - b);
    if (pat.shapeId) usedShapeIds.add(pat.shapeId);
    for (const [stopIdx] of pat.stops) {
      if (stopRoutes[stopIdx].size < 25) {
        stopRoutes[stopIdx].add(pat.busNumber);
      }
    }
    patterns.push(pat);
  }

  // Attach top route numbers to each stop
  for (let i = 0; i < stops.length; i++) {
    stops[i].r = Array.from(stopRoutes[i]);
  }

  // Stream shapes.txt and simplify polylines
  console.log('Streaming and simplifying shapes.txt...');
  const rawShapes = new Map();
  const shapesPath = path.join(SOURCE_DIR, 'shapes.txt');
  if (fs.existsSync(shapesPath)) {
    const rl = readline.createInterface({
      input: fs.createReadStream(shapesPath),
      crlfDelay: Infinity,
    });
    let headers = null;
    let idxId = 0;
    let idxLat = 1;
    let idxLon = 2;
    let idxSeq = 3;
    for await (const line of rl) {
      if (!line) continue;
      const v = parseCSVLine(line);
      if (!headers) {
        headers = v.map((h) => h.trim());
        idxId = headers.indexOf('shape_id');
        idxLat = headers.indexOf('shape_pt_lat');
        idxLon = headers.indexOf('shape_pt_lon');
        idxSeq = headers.indexOf('shape_pt_sequence');
        continue;
      }
      const shapeId = v[idxId];
      if (!usedShapeIds.has(shapeId)) continue;
      const lat = Number(v[idxLat]);
      const lng = Number(v[idxLon]);
      const seq = Number(v[idxSeq]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(seq)) continue;
      let pts = rawShapes.get(shapeId);
      if (!pts) {
        pts = [];
        rawShapes.set(shapeId, pts);
      }
      pts.push([seq, lat, lng]);
    }
  }

  const simplifiedShapes = {};
  for (const [shapeId, pts] of rawShapes.entries()) {
    pts.sort((a, b) => a[0] - b[0]);
    const coords = pts.map((p) => [p[1], p[2]]);
    simplifiedShapes[shapeId] = simplifyPolyline(coords, 0.00028);
  }

  // Sort patterns by busNumber for predictable UI listing
  patterns.sort((a, b) => a.busNumber.localeCompare(b.busNumber));

  const feed = feedInfoRows[0] || {};
  const agency = agencyRows[0] || {};

  const coreBundle = {
    meta: {
      sourceRepo: 'https://github.com/ponraghuram/bmtc-gtfs',
      upstreamRepo: feed.feed_publisher_url || 'https://github.com/Vonter/bmtc-gtfs',
      agencyName: agency.agency_name || 'BMTC',
      agencyTimezone: agency.agency_timezone || 'Asia/Kolkata',
      feedVersion: feed.feed_version || 'unknown',
      feedStartDate: feed.feed_start_date || '',
      feedEndDate: feed.feed_end_date || '',
      generatedAt: new Date().toISOString(),
      routeCount: routeMetaMap.size,
      patternCount: patterns.length,
      stopCount: stops.length,
      tripCount: totalValidTrips,
      shapeCount: Object.keys(simplifiedShapes).length,
      isUnofficial: true,
    },
    calendar: calendarRows.map((c) => ({
      serviceId: c.service_id,
      days: [
        c.monday === '1',
        c.tuesday === '1',
        c.wednesday === '1',
        c.thursday === '1',
        c.friday === '1',
        c.saturday === '1',
        c.sunday === '1',
      ],
      startDate: c.start_date,
      endDate: c.end_date,
    })),
    calendarDates: calendarDateRows.map((cd) => ({
      serviceId: cd.service_id,
      date: cd.date,
      exceptionType: Number(cd.exception_type),
    })),
    stops,
    patterns,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const corePath = path.join(OUT_DIR, 'bmtc-core.json');
  const shapesOutPath = path.join(OUT_DIR, 'bmtc-shapes.json');

  fs.writeFileSync(corePath, JSON.stringify(coreBundle));
  fs.writeFileSync(shapesOutPath, JSON.stringify(simplifiedShapes));

  const coreMb = (fs.statSync(corePath).size / (1024 * 1024)).toFixed(2);
  const shapesMb = (fs.statSync(shapesOutPath).size / (1024 * 1024)).toFixed(2);
  console.log(`Built bmtc-core.json (${coreMb} MB) and bmtc-shapes.json (${shapesMb} MB)`);
  console.log(`Meta:`, coreBundle.meta);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
