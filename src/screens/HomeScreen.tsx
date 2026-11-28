import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  Bus,
  Clock,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { BmtcRouteMap } from '../components/DemoTransitMap';
import { GtfsDatasetBanner } from '../components/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import { requestCurrentDeviceLocation } from '../services/locationService';
import { transitProvider } from '../services/transitProvider';
import type {
  BusStop,
  GtfsSyncMeta,
  JourneyQuery,
  NearbyBusStop,
  UserCoordinates,
} from '../types/transit';

interface HomeScreenProps {
  allStops: BusStop[];
  gtfsMeta: GtfsSyncMeta | null;
  userLocation: UserCoordinates | null;
  nearbyStops: NearbyBusStop[];
  onLocationUpdated: (
    coords: UserCoordinates | null,
    nearby: NearbyBusStop[]
  ) => void;
  onFindBuses: (query: JourneyQuery, usedCurrentLocation: boolean) => void;
  onQuickTrackFavourite: (params: {
    routeId: string;
    boardingStop: string;
    destinationStop: string;
  }) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const QUICK_CORRIDORS = [
  {
    label: 'Silk Board → Hebbala',
    busNumber: '500-D',
    boarding: 'Central Silk Board',
    destination: 'Hebbala Bridge',
  },
  {
    label: 'Majestic → Kadugodi',
    busNumber: '335-E',
    boarding: 'Kempegowda Bus Station',
    destination: 'Kadugodi Bus Station',
  },
  {
    label: 'HSR BDA → Airport',
    busNumber: 'KIA-7A',
    boarding: 'BDA Complex HSR Layout',
    destination: 'Kempegowda International Airport',
  },
  {
    label: 'Brigade Rd → Bannerughatta',
    busNumber: 'G-4',
    boarding: 'Brigade Road',
    destination: 'Bannerughatta National Park',
  },
];

function filterStopSuggestions(allStops: BusStop[], query: string): BusStop[] {
  const q = query.trim().toLowerCase();
  if (!q) return allStops.slice(0, 6);

  const exactOrPrefix: BusStop[] = [];
  const partial: BusStop[] = [];

  for (const s of allStops) {
    const en = s.name.toLowerCase();
    const kn = (s.nameKn || '').toLowerCase();
    if (en.startsWith(q) || (kn && kn.startsWith(q))) {
      exactOrPrefix.push(s);
    } else if (en.includes(q) || (kn && kn.includes(q))) {
      partial.push(s);
    }
    if (exactOrPrefix.length >= 6) break;
  }

  return [...exactOrPrefix, ...partial].slice(0, 6);
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  allStops,
  gtfsMeta,
  userLocation,
  nearbyStops,
  onLocationUpdated,
  onFindBuses,
  onQuickTrackFavourite,
  onOpenAuth,
}) => {
  const {
    user,
    isGuest,
    profile,
    favourites,
    recentJourneys,
    resendVerificationEmail,
    refreshAuthUser,
    toggleFavourite,
    removeRecentJourney,
  } = useAuth();

  const [busNumber, setBusNumber] = useState('');
  const [boardingStop, setBoardingStop] = useState(profile?.homeStop || '');
  const [destinationStop, setDestinationStop] = useState('');
  const [usedCurrentLocation, setUsedCurrentLocation] = useState(false);

  const [activeField, setActiveField] = useState<'boarding' | 'destination' | null>(
    null
  );
  const [searchError, setSearchError] = useState<string | null>(null);

  // Privacy-first GPS prompt state
  const [showLocationConsent, setShowLocationConsent] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Verification banner state
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  const boardingSuggestions = useMemo(
    () => filterStopSuggestions(allStops, boardingStop),
    [allStops, boardingStop]
  );

  const destinationSuggestions = useMemo(
    () => filterStopSuggestions(allStops, destinationStop),
    [allStops, destinationStop]
  );

  const handleRequestLocation = async () => {
    setGpsError(null);
    setGpsLoading(true);
    const result = await requestCurrentDeviceLocation();
    if (result.ok) {
      const nearby = await transitProvider.getNearbyStops(
        result.coordinates.lat,
        result.coordinates.lng,
        6
      );
      onLocationUpdated(result.coordinates, nearby);
      setShowLocationConsent(false);
      if (nearby.length > 0 && !boardingStop.trim()) {
        setBoardingStop(nearby[0].stop.name);
        setUsedCurrentLocation(true);
      }
    } else {
      setGpsError(result.message);
      setShowLocationConsent(false);
    }
    setGpsLoading(false);
  };

  const handleSwapStops = () => {
    setBoardingStop(destinationStop);
    setDestinationStop(boardingStop);
    setUsedCurrentLocation(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);

    const hasBusNum = busNumber.trim().length > 0;
    const hasBoarding = boardingStop.trim().length > 0;
    const hasDest = destinationStop.trim().length > 0;

    if (!hasBusNum && (!hasBoarding || !hasDest)) {
      setSearchError(
        'Enter both a boarding point and destination (in English or Kannada), or search by bus number.'
      );
      return;
    }

    if (
      hasBoarding &&
      hasDest &&
      boardingStop.trim().toLowerCase() === destinationStop.trim().toLowerCase()
    ) {
      setSearchError('Boarding point and destination cannot be the same stop.');
      return;
    }

    onFindBuses(
      {
        busNumber: busNumber.trim(),
        boardingStop: boardingStop.trim(),
        destinationStop: destinationStop.trim(),
      },
      usedCurrentLocation
    );
  };

  const displayName = user
    ? profile?.displayName || user.displayName || 'Bangalore Commuter'
    : 'Guest';

  const lastUpdatedLabel = gtfsMeta
    ? new Date(gtfsMeta.lastSyncedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : undefined;

  return (
    <div className="space-y-6">
      {/* Verification Reminder for unverified email/password signups */}
      {user && !user.emailVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Verify your email to save routes</p>
              <p className="text-amber-800 text-xs mt-0.5">
                {verificationNotice ||
                  'BMTC schedule search works right away. Verify your email address to enable cloud-synced favourites and recent searches.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                setVerificationNotice('Verification link sent to your inbox.');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={() => void refreshAuthUser()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-950 whitespace-nowrap"
            >
              I Verified
            </button>
          </div>
        </div>
      )}

      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-blue-700">
            Bengaluru BMTC Journey Planner
            {isGuest && !user ? ' · Guest Access' : ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
            {user ? `Hello, ${displayName.split(' ')[0]}` : 'Welcome to SmartBus AI'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Search{' '}
            {gtfsMeta
              ? `${gtfsMeta.routeCount.toLocaleString()} BMTC routes & ${allStops.length.toLocaleString()} stops`
              : 'BMTC routes & stops'}{' '}
            in English or Kannada.
          </p>
        </div>
        <GtfsDatasetBanner compact />
      </div>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Journey Search Card + Nearby Stops */}
        <div className="lg:col-span-7 space-y-5">
          <form
            onSubmit={handleSearchSubmit}
            className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Where are you heading?
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (userLocation) {
                    void handleRequestLocation();
                  } else {
                    setShowLocationConsent(true);
                  }
                }}
                disabled={gpsLoading}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {gpsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                {gpsLoading ? 'Locating...' : 'Use My Location'}
              </button>
            </div>

            {/* Privacy Consent Explanation Sheet */}
            {showLocationConsent && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold text-slate-900">
                      Share your current location?
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      SmartBus AI uses a one-time device GPS reading strictly to find nearby Bengaluru BMTC bus stops and help set your boarding point. Your location is never tracked in the background or stored on our servers.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLocationConsent(false)}
                    aria-label="Close location notice"
                    className="text-slate-400 hover:text-slate-700 p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRequestLocation()}
                    disabled={gpsLoading}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
                  >
                    Allow &amp; Detect Stops
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLocationConsent(false)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Enter Manually Instead
                  </button>
                </div>
              </div>
            )}

            {/* GPS Permission Denied / Unavailable Fallback */}
            {gpsError && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start justify-between gap-2">
                <span>{gpsError}</span>
                <button
                  type="button"
                  onClick={() => setGpsError(null)}
                  className="text-amber-800 font-semibold hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Bus Number Search */}
            <div>
              <label
                htmlFor="bus-number-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Bus Number (optional)
              </label>
              <div className="relative">
                <Bus className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="bus-number-input"
                  type="text"
                  maxLength={24}
                  value={busNumber}
                  onChange={(e) => setBusNumber(e.target.value)}
                  placeholder="e.g. 500-D, 335-E, KIA-7A, G-4, 401"
                  className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
            </div>

            {/* Boarding & Destination Inputs (English & Kannada) */}
            <div className="space-y-3 relative">
              <div className="relative">
                <label
                  htmlFor="boarding-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Boarding Point (English or ಕನ್ನಡ)
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="boarding-input"
                    type="text"
                    maxLength={120}
                    value={boardingStop}
                    onFocus={() => setActiveField('boarding')}
                    onBlur={() => setTimeout(() => setActiveField(null), 160)}
                    onChange={(e) => {
                      setBoardingStop(e.target.value);
                      setUsedCurrentLocation(false);
                      setActiveField('boarding');
                    }}
                    placeholder="e.g. Central Silk Board or ಕೆಂಪೇಗೌಡ ಬಸ್ ನಿಲ್ದಾಣ"
                    className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  {boardingStop && (
                    <button
                      type="button"
                      aria-label="Clear boarding point"
                      onClick={() => {
                        setBoardingStop('');
                        setUsedCurrentLocation(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {activeField === 'boarding' && boardingSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
                    {boardingSuggestions.map((s) => (
                      <button
                        key={s.stopId}
                        type="button"
                        onMouseDown={() => {
                          setBoardingStop(s.name);
                          setUsedCurrentLocation(false);
                          setActiveField(null);
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {s.name}
                            {s.nameKn ? (
                              <span className="font-normal text-slate-600">
                                {' '}
                                · {s.nameKn}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Routes: {s.routes.slice(0, 6).join(', ')}
                            {s.routes.length > 6 ? ` +${s.routes.length - 6}` : ''}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end -my-1">
                <button
                  type="button"
                  onClick={handleSwapStops}
                  className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Swap stops
                </button>
              </div>

              <div className="relative">
                <label
                  htmlFor="destination-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Destination (English or ಕನ್ನಡ)
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-900 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="destination-input"
                    type="text"
                    maxLength={120}
                    value={destinationStop}
                    onFocus={() => setActiveField('destination')}
                    onBlur={() => setTimeout(() => setActiveField(null), 160)}
                    onChange={(e) => {
                      setDestinationStop(e.target.value);
                      setActiveField('destination');
                    }}
                    placeholder="e.g. Hebbala Bridge, Marathahalli, ಕಾಡುಗೋಡಿ"
                    className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  {destinationStop && (
                    <button
                      type="button"
                      aria-label="Clear destination"
                      onClick={() => setDestinationStop('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {activeField === 'destination' &&
                  destinationSuggestions.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
                      {destinationSuggestions.map((s) => (
                        <button
                          key={s.stopId}
                          type="button"
                          onMouseDown={() => {
                            setDestinationStop(s.name);
                            setActiveField(null);
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-b-0"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {s.name}
                              {s.nameKn ? (
                                <span className="font-normal text-slate-600">
                                  {' '}
                                  · {s.nameKn}
                                </span>
                              ) : null}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              Routes: {s.routes.slice(0, 6).join(', ')}
                              {s.routes.length > 6 ? ` +${s.routes.length - 6}` : ''}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            </div>

            {searchError && (
              <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl px-3.5 py-2.5">
                {searchError}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <Search className="w-4 h-4" />
              Find My Bus
            </button>

            {/* Quick Corridor Presets */}
            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-500 mb-2">
                Popular BMTC Corridors
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_CORRIDORS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setBusNumber(item.busNumber);
                      setBoardingStop(item.boarding);
                      setDestinationStop(item.destination);
                      setUsedCurrentLocation(false);
                      setSearchError(null);
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-xs font-medium text-slate-700 transition-colors"
                  >
                    {item.busNumber} · {item.label}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {/* Unofficial GTFS Notice & Attribution */}
          <GtfsDatasetBanner lastUpdated={lastUpdatedLabel} />

          {/* Nearby Bus Stops (Shown after user activates GPS) */}
          {nearbyStops.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Nearby Bus Stops
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sorted by distance from your current GPS position · BMTC GTFS
                  </p>
                </div>
                <span className="font-mono text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded px-2 py-0.5">
                  GPS ACTIVE
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {nearbyStops.map((item) => {
                  const isSelected =
                    boardingStop.toLowerCase() === item.stop.name.toLowerCase();
                  return (
                    <div
                      key={item.stop.stopId}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.stop.name}
                        </p>
                        {item.stop.nameKn && (
                          <p className="text-xs text-slate-600 truncate">
                            {item.stop.nameKn}
                          </p>
                        )}
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          <span className="font-mono font-medium text-slate-700">
                            {item.distanceLabel}
                          </span>{' '}
                          · Routes: {item.availableRoutes.slice(0, 6).join(', ')}
                          {item.availableRoutes.length > 6
                            ? ` +${item.availableRoutes.length - 6}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBoardingStop(item.stop.name);
                          setUsedCurrentLocation(true);
                        }}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-800 hover:bg-blue-50 hover:text-blue-700'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Set Boarding'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: BMTC Map + Favourites + Recent Searches */}
        <div className="lg:col-span-5 space-y-5">
          <BmtcRouteMap
            userLocation={userLocation}
            nearbyStops={nearbyStops}
            allStops={allStops}
            selectedBoardingStop={boardingStop}
            selectedDestinationStop={destinationStop}
            onSelectStopFromMap={(stopName) => {
              setBoardingStop(stopName);
              setUsedCurrentLocation(false);
            }}
            heightClass="h-64"
          />

          {/* Favourite Bus Routes */}
          <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-blue-700" />
                Favourite Bus Routes
              </h2>
              <span className="text-xs font-mono text-slate-500">
                {favourites.length} saved
              </span>
            </div>

            {favourites.length === 0 ? (
              <div className="space-y-3 py-1">
                <p className="text-xs text-slate-500 leading-relaxed">
                  {user
                    ? 'No favourite routes yet. Bookmark any bus on the search results screen for 1-tap tracking here.'
                    : 'No favourite routes saved on this device yet. Bookmark any bus to save it locally for free, or sign in optionally to sync across devices.'}
                </p>
                {!user && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                    >
                      Sign Up Free
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {favourites.map((fav) => (
                  <div
                    key={fav.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onQuickTrackFavourite({
                          routeId: fav.routeId,
                          boardingStop: fav.boardingStop,
                          destinationStop: fav.destinationStop,
                        })
                      }
                      className="min-w-0 flex-1 text-left group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                          {fav.busNumber}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                          {fav.routeName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 truncate">
                        {fav.boardingStop} → {fav.destinationStop}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Track ${fav.busNumber}`}
                        onClick={() =>
                          onQuickTrackFavourite({
                            routeId: fav.routeId,
                            boardingStop: fav.boardingStop,
                            destinationStop: fav.destinationStop,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-blue-700 hover:bg-blue-50"
                      >
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${fav.busNumber} from favourites`}
                        onClick={() =>
                          void toggleFavourite({
                            routeId: fav.routeId,
                            busNumber: fav.busNumber,
                            routeName: fav.routeName,
                            boardingStop: fav.boardingStop,
                            destinationStop: fav.destinationStop,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recently Searched Journeys */}
          <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-600" />
                Recent Searches
              </h2>
              <span className="text-xs font-mono text-slate-500">
                {recentJourneys.length}
              </span>
            </div>

            {recentJourneys.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed py-2">
                Your recent Bengaluru bus searches will appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentJourneys.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onFindBuses(
                          {
                            busNumber: item.busNumberQuery,
                            boardingStop: item.boardingStop,
                            destinationStop: item.destinationStop,
                          },
                          item.usedCurrentLocation
                        )
                      }
                      className="min-w-0 flex-1 text-left hover:text-blue-700"
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.boardingStop} → {item.destinationStop}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {item.busNumberQuery
                          ? `Bus ${item.busNumberQuery}`
                          : 'All matching buses'}
                        {item.usedCurrentLocation ? ' · Used GPS' : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete recent journey"
                      onClick={() => void removeRecentJourney(item.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
