import React, { useCallback, useEffect, useState } from 'react';
import { Bus, Home, Loader2, Search, User as UserIcon } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SmartBusLogo } from './components/SmartBusLogo';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ArrivalPredictionScreen } from './screens/ArrivalPredictionScreen';
import { AuthScreen } from './screens/AuthScreen';
import { BusSelectionScreen } from './screens/BusSelectionScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { transitProvider } from './services/transitProvider';
import type {
  BusArrivalPrediction,
  BusRoute,
  BusSearchMatch,
  BusStop,
  GtfsSyncMeta,
  JourneyQuery,
  NearbyBusStop,
  UserCoordinates,
} from './types/transit';

type SignedOutView = 'welcome' | 'login' | 'signup';
type AppScreen = 'home' | 'select_bus' | 'prediction' | 'profile';

const SmartBusShell: React.FC = () => {
  const {
    user,
    isGuest,
    loading,
    enterGuestMode,
    signInWithGoogle,
    logJourneySearch,
  } = useAuth();

  const [signedOutView, setSignedOutView] = useState<SignedOutView>('welcome');
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | null>(
    null
  );
  const [screen, setScreen] = useState<AppScreen>('home');

  const [allStops, setAllStops] = useState<BusStop[]>([]);
  const [allRoutes, setAllRoutes] = useState<BusRoute[]>([]);
  const [gtfsMeta, setGtfsMeta] = useState<GtfsSyncMeta | null>(null);
  const [gtfsError, setGtfsError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<UserCoordinates | null>(null);
  const [nearbyStops, setNearbyStops] = useState<NearbyBusStop[]>([]);

  const [activeQuery, setActiveQuery] = useState<JourneyQuery>({
    busNumber: '',
    boardingStop: '',
    destinationStop: '',
  });
  const [searchMatches, setSearchMatches] = useState<BusSearchMatch[]>([]);
  const [searchingBuses, setSearchingBuses] = useState(false);
  const [isAlternativeMode, setIsAlternativeMode] = useState(false);

  const [prediction, setPrediction] = useState<BusArrivalPrediction | null>(null);
  const [loadingPrediction, setLoadingPrediction] = useState(false);

  const loadTransitCatalog = useCallback(async () => {
    try {
      setGtfsError(null);
      await transitProvider.ensureInitialized();
      const [stops, routes, meta] = await Promise.all([
        transitProvider.getAllStops(),
        transitProvider.getAllRoutes(),
        transitProvider.getDatasetMeta(),
      ]);
      setAllStops(stops);
      setAllRoutes(routes);
      setGtfsMeta(meta);
    } catch (err) {
      setGtfsError(
        err instanceof Error
          ? err.message
          : 'Could not load BMTC GTFS schedule dataset.'
      );
    }
  }, []);

  useEffect(() => {
    void loadTransitCatalog();
    const unsub = transitProvider.subscribeMetaUpdates((meta) => {
      setGtfsMeta(meta);
    });
    return unsub;
  }, [loadTransitCatalog]);

  // Reset navigation cleanly on auth change
  useEffect(() => {
    if (user) {
      setAuthModalMode(null);
      setScreen('home');
    } else if (!isGuest) {
      setSignedOutView('welcome');
      setUserLocation(null);
      setNearbyStops([]);
      setPrediction(null);
      setSearchMatches([]);
    }
  }, [user?.uid, isGuest]);

  const handleFindBuses = async (
    query: JourneyQuery,
    usedCurrentLocation: boolean
  ) => {
    setActiveQuery(query);
    setIsAlternativeMode(false);
    setSearchingBuses(true);
    setScreen('select_bus');

    try {
      const results = await transitProvider.searchBuses(query);
      setSearchMatches(results);

      if (query.boardingStop && query.destinationStop) {
        void logJourneySearch({
          busNumberQuery: query.busNumber || '',
          boardingStop: query.boardingStop,
          destinationStop: query.destinationStop,
          usedCurrentLocation,
        });
      }
    } finally {
      setSearchingBuses(false);
    }
  };

  const handleBrowseAllDemoRoutes = async () => {
    setActiveQuery({ busNumber: '', boardingStop: '', destinationStop: '' });
    setIsAlternativeMode(false);
    setSearchingBuses(true);
    setScreen('select_bus');
    try {
      const results = await transitProvider.searchBuses({
        busNumber: '',
        boardingStop: '',
        destinationStop: '',
      });
      setSearchMatches(results);
    } finally {
      setSearchingBuses(false);
    }
  };

  const handleTrackBus = async (
    routeId: string,
    boardingStopName: string,
    destinationStopName: string
  ) => {
    setLoadingPrediction(true);
    setScreen('prediction');
    try {
      const pred = await transitProvider.getArrivalPrediction(
        routeId,
        boardingStopName,
        destinationStopName
      );
      setPrediction(pred);
    } finally {
      setLoadingPrediction(false);
    }
  };

  const handleFindAnotherBus = async () => {
    if (!prediction) return;
    const { route, boardingStop, destinationStop } = prediction.match;
    setIsAlternativeMode(true);
    setSearchingBuses(true);
    setScreen('select_bus');
    setActiveQuery({
      busNumber: '',
      boardingStop: boardingStop.name,
      destinationStop: destinationStop.name,
    });

    try {
      const alts = await transitProvider.getAlternativeBuses(
        route.routeId,
        boardingStop.name,
        destinationStop.name
      );
      setSearchMatches(alts);
    } finally {
      setSearchingBuses(false);
    }
  };

  const handleOpenArrivalTracker = async () => {
    if (prediction) {
      setScreen('prediction');
      return;
    }

    if (searchMatches.length > 0) {
      const firstMatch = searchMatches[0];
      await handleTrackBus(
        firstMatch.route.routeId,
        firstMatch.boardingStop.name,
        firstMatch.destinationStop.name
      );
      return;
    }

    const routes =
      allRoutes.length > 0 ? allRoutes : await transitProvider.getAllRoutes();
    const defaultRoute = routes[0];
    if (defaultRoute) {
      await handleTrackBus(
        defaultRoute.routeId,
        defaultRoute.origin,
        defaultRoute.destination
      );
    } else {
      setScreen('prediction');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col items-center justify-center p-6">
        <SmartBusLogo size="lg" showTagline />
        <div className="mt-6 flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 text-blue-700 animate-spin" />
          <span>Loading your SmartBus AI workspace...</span>
        </div>
      </div>
    );
  }

  // Optional Auth flow opened from inside Guest mode
  if (!user && authModalMode) {
    return (
      <AuthScreen
        initialMode={authModalMode}
        onBack={() => setAuthModalMode(null)}
      />
    );
  }

  if (!user && !isGuest) {
    if (signedOutView === 'welcome') {
      return (
        <WelcomeScreen
          onContinueAsGuest={() => {
            enterGuestMode();
            setScreen('home');
          }}
          onNavigateAuth={(mode) => setSignedOutView(mode)}
          onGoogleSignIn={signInWithGoogle}
        />
      );
    }
    return (
      <AuthScreen
        initialMode={signedOutView}
        onBack={() => setSignedOutView('welcome')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col pb-20 md:pb-8">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded-xl"
          >
            <SmartBusLogo size="sm" />
          </button>

          {/* Desktop 1-line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setScreen('home')}
              className={`whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors ${
                screen === 'home' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              Journey Search
            </button>
            <button
              type="button"
              onClick={() => {
                if (searchMatches.length === 0) {
                  void handleBrowseAllDemoRoutes();
                } else {
                  setScreen('select_bus');
                }
              }}
              className={`whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors ${
                screen === 'select_bus' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              Buses
            </button>
            <button
              type="button"
              onClick={() => void handleOpenArrivalTracker()}
              className={`whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors ${
                screen === 'prediction' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              Timetable &amp; Map
            </button>
            <button
              type="button"
              onClick={() => setScreen('profile')}
              className={`whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors ${
                screen === 'profile' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              {isGuest ? 'Guest & Sync' : 'Profile & Sync'}
            </button>
          </nav>

          {/* Primary Right Action */}
          <div className="flex items-center gap-2 shrink-0">
            {isGuest && !user ? (
              <button
                type="button"
                onClick={() => setAuthModalMode('login')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <UserIcon className="w-3.5 h-3.5" />
                Log In / Sign Up
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setScreen('profile')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span className="max-w-[110px] truncate">
                  {user?.displayName?.split(' ')[0] || 'Account'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {gtfsError && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-900 rounded-2xl p-4 text-xs sm:text-sm flex items-center justify-between gap-3">
            <span>{gtfsError}</span>
            <button
              type="button"
              onClick={() => void loadTransitCatalog()}
              className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {screen === 'home' && (
          <HomeScreen
            allStops={allStops}
            gtfsMeta={gtfsMeta}
            userLocation={userLocation}
            nearbyStops={nearbyStops}
            onLocationUpdated={(coords, nearby) => {
              setUserLocation(coords);
              setNearbyStops(nearby);
            }}
            onFindBuses={(q, usedLoc) => void handleFindBuses(q, usedLoc)}
            onQuickTrackFavourite={({ routeId, boardingStop, destinationStop }) =>
              void handleTrackBus(routeId, boardingStop, destinationStop)
            }
            onOpenAuth={(mode) => setAuthModalMode(mode)}
          />
        )}

        {screen === 'select_bus' && (
          <BusSelectionScreen
            query={activeQuery}
            matches={searchMatches}
            gtfsMeta={gtfsMeta}
            loading={searchingBuses}
            isAlternativeView={isAlternativeMode}
            onBack={() =>
              setScreen(isAlternativeMode && prediction ? 'prediction' : 'home')
            }
            onTrackBus={(match) =>
              void handleTrackBus(
                match.route.routeId,
                match.boardingStop.name,
                match.destinationStop.name
              )
            }
            onBrowseAllDemoRoutes={() => void handleBrowseAllDemoRoutes()}
            onOpenAuth={(mode) => setAuthModalMode(mode)}
          />
        )}

        {screen === 'prediction' && (
          <ArrivalPredictionScreen
            prediction={prediction}
            allRoutes={allRoutes}
            loading={loadingPrediction}
            userLocation={userLocation}
            onBack={() =>
              setScreen(searchMatches.length > 0 ? 'select_bus' : 'home')
            }
            onRefresh={() => {
              if (!prediction) return;
              void handleTrackBus(
                prediction.match.route.routeId,
                prediction.match.boardingStop.name,
                prediction.match.destinationStop.name
              );
            }}
            onSelectRoute={(route) =>
              void handleTrackBus(route.routeId, route.origin, route.destination)
            }
            onFindAnotherBus={() => void handleFindAnotherBus()}
            onOpenAuth={(mode) => setAuthModalMode(mode)}
          />
        )}

        {screen === 'profile' && (
          <ProfileScreen
            allStops={allStops}
            gtfsMeta={gtfsMeta}
            userLocation={userLocation}
            onClearLocation={() => {
              setUserLocation(null);
              setNearbyStops([]);
            }}
            onOpenAuth={(mode) => setAuthModalMode(mode)}
            onDatasetSynced={loadTransitCatalog}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (Hidden on Desktop) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className={`h-full flex flex-col items-center justify-center gap-1 ${
              screen === 'home' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (searchMatches.length === 0) {
                void handleBrowseAllDemoRoutes();
              } else {
                setScreen('select_bus');
              }
            }}
            className={`h-full flex flex-col items-center justify-center gap-1 ${
              screen === 'select_bus' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Search className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Buses</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenArrivalTracker()}
            className={`h-full flex flex-col items-center justify-center gap-1 ${
              screen === 'prediction' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Bus className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Timetable</span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('profile')}
            className={`h-full flex flex-col items-center justify-center gap-1 ${
              screen === 'profile' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SmartBusShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
