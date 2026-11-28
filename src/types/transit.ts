export type CommuterType = 'student' | 'office' | 'daily';

export type ArrivalStatusType =
  | 'SCHEDULED'
  | 'NO_TRIPS_REMAINING'
  | 'ON_TIME'
  | 'DELAYED_5'
  | 'DELAYED_10'
  | 'DELAYED_TRAFFIC';

export type DataSourceMode = 'BMTC_GTFS_STATIC' | 'LIVE_BMTC_FEED';

export interface BusStop {
  stopId: string;
  name: string;
  nameKn?: string;
  desc?: string;
  area: string;
  lat: number;
  lng: number;
  routes: string[];
  /** All underlying platform stop indices/IDs sharing this stop name */
  stopIds?: string[];
  isGtfsData: boolean;
}

export interface RouteStopNode {
  stopId: string;
  name: string;
  nameKn?: string;
  area: string;
  lat: number;
  lng: number;
  /** Offset in minutes from trip origin */
  offsetMinutes: number;
}

export interface BusRoute {
  routeId: string;
  gtfsRouteId: string;
  busNumber: string;
  routeName: string;
  serviceType:
    | 'AC Vajra'
    | 'Vayu Vajra Airport'
    | 'Metro Feeder'
    | 'BMTC Ordinary / Express';
  origin: string;
  destination: string;
  directionId: string;
  headsign: string;
  serviceId: string;
  shapeId: string;
  scheduleDaysLabel: string;
  frequencyMinutes: number;
  fareEstimateInr: number;
  minFareInr: number;
  maxFareInr: number;
  /** Sorted trip start times in minutes from 00:00 IST */
  departuresMinutes: number[];
  stops: RouteStopNode[];
  isGtfsData: boolean;
}

export interface GtfsSyncMeta {
  sourceRepo: string;
  upstreamRepo: string;
  agencyName: string;
  agencyTimezone: string;
  feedVersion: string;
  feedStartDate: string;
  feedEndDate: string;
  generatedAt: string;
  lastSyncedAt: string;
  routeCount: number;
  patternCount: number;
  stopCount: number;
  tripCount: number;
  shapeCount: number;
  isUnofficial: true;
  originKind: 'bundled_gtfs' | 'indexeddb_cache' | 'manual_csv_import';
}

export interface AdminBusUpdate {
  id: string;
  updateId: string;
  busNumber: string;
  routeId?: string;
  title: string;
  note: string;
  isActive: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusSearchMatch {
  route: BusRoute;
  boardingStop: RouteStopNode;
  destinationStop: RouteStopNode;
  scheduledArrivalTime: string;
  estimatedArrivalTime: string;
  minutesUntilArrival: number;
  isNextDaySchedule: boolean;
  upcomingDeparturesAtStop: string[];
  delayMinutes: number;
  status: ArrivalStatusType;
  scheduleNote: string;
  stopsBetweenCount: number;
  dataSource: DataSourceMode;
  isTimetableOnly: boolean;
  adminNotes: AdminBusUpdate[];
}

export interface UpcomingStopArrival {
  stop: RouteStopNode;
  scheduledTime: string;
  status: 'BEFORE_BOARDING' | 'BOARDING' | 'UPCOMING' | 'DESTINATION';
  isBoardingStop: boolean;
  isDestinationStop: boolean;
}

export interface LiveTrackingStatus {
  available: boolean;
  statusLabel: string;
  message: string;
  lat?: number;
  lng?: number;
  headingLabel?: string;
}

export interface BusArrivalPrediction {
  match: BusSearchMatch;
  upcomingStops: UpcomingStopArrival[];
  routeShape: [number, number][];
  liveTracking: LiveTrackingStatus;
  dataSource: DataSourceMode;
  lastUpdatedLabel: string;
  meta: GtfsSyncMeta;
}

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
  isWithinBangaloreMetroArea: boolean;
}

export interface NearbyBusStop {
  stop: BusStop;
  distanceMeters: number;
  distanceLabel: string;
  availableRoutes: string[];
  isGtfsData: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  commuterType: CommuterType;
  homeStop?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FavouriteRoute {
  id: string;
  userId: string;
  routeId: string;
  busNumber: string;
  routeName: string;
  boardingStop: string;
  destinationStop: string;
  createdAt?: unknown;
}

export interface RecentJourney {
  id: string;
  userId: string;
  busNumberQuery: string;
  boardingStop: string;
  destinationStop: string;
  usedCurrentLocation: boolean;
  searchedAt?: unknown;
}

export interface JourneyQuery {
  busNumber?: string;
  boardingStop: string;
  destinationStop: string;
}

/**
 * Modular provider contract designed so an authorised live BMTC GPS / GTFS-RT
 * feed can plug in without modifying UI components.
 */
export interface TransitDataProvider {
  readonly mode: DataSourceMode;
  readonly providerName: string;
  ensureInitialized(): Promise<void>;
  getDatasetMeta(): Promise<GtfsSyncMeta>;
  getAllStops(): Promise<BusStop[]>;
  getAllRoutes(): Promise<BusRoute[]>;
  searchStops(query: string, limit?: number): Promise<BusStop[]>;
  searchBuses(query: JourneyQuery): Promise<BusSearchMatch[]>;
  getArrivalPrediction(
    routeId: string,
    boardingStopName: string,
    destinationStopName: string
  ): Promise<BusArrivalPrediction | null>;
  getAlternativeBuses(
    excludeRouteId: string,
    boardingStopName: string,
    destinationStopName: string
  ): Promise<BusSearchMatch[]>;
  getNearbyStops(lat: number, lng: number, limit?: number): Promise<NearbyBusStop[]>;
  subscribeMetaUpdates?(listener: (meta: GtfsSyncMeta) => void): () => void;
}
