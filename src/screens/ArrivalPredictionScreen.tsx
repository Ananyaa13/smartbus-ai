import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Clock,
  IndianRupee,
  Info,
  Loader2,
  Radio,
  RefreshCw,
  Route,
} from 'lucide-react';
import { BmtcRouteMap } from '../components/DemoTransitMap';
import {
  GtfsDatasetBanner,
  StatusIndicator,
} from '../components/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import type {
  BusArrivalPrediction,
  BusRoute,
  UserCoordinates,
} from '../types/transit';

interface ArrivalPredictionScreenProps {
  prediction: BusArrivalPrediction | null;
  allRoutes: BusRoute[];
  loading: boolean;
  userLocation: UserCoordinates | null;
  onBack: () => void;
  onRefresh: () => void;
  onSelectRoute: (route: BusRoute) => void;
  onFindAnotherBus: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export const ArrivalPredictionScreen: React.FC<ArrivalPredictionScreenProps> = ({
  prediction,
  allRoutes,
  loading,
  userLocation,
  onBack,
  onRefresh,
  onSelectRoute,
  onFindAnotherBus,
  onOpenAuth,
}) => {
  const { user, favourites, toggleFavourite } = useAuth();
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-12 flex flex-col items-center justify-center text-center">
        <Loader2 className="w-7 h-7 text-blue-700 animate-spin" />
        <p className="text-sm font-semibold text-slate-900 mt-3">
          Loading BMTC GTFS timetable &amp; route geometry...
        </p>
      </div>
    );
  }

  if (!prediction) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
        <p className="text-sm text-slate-600">
          Could not load timetable details for this bus route.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold"
        >
          Back to Buses
        </button>
      </div>
    );
  }

  const { match, upcomingStops, liveTracking, lastUpdatedLabel, meta } =
    prediction;
  const isFav = favourites.some((f) => f.routeId === match.route.routeId);
  const lastUpdatedDate = new Date(meta.lastSyncedAt).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back to bus selection"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:text-blue-700 hover:border-blue-300 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold bg-blue-700 text-white px-2.5 py-0.5 rounded-md">
                {match.route.busNumber}
              </span>
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                {match.route.routeName}
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {match.route.origin} → {match.route.destination} ·{' '}
              {match.route.serviceType}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh schedule calculation"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={async () => {
              setSaveNotice(null);
              try {
                const saved = await toggleFavourite({
                  routeId: match.route.routeId,
                  busNumber: match.route.busNumber,
                  routeName: match.route.routeName,
                  boardingStop: match.boardingStop.name,
                  destinationStop: match.destinationStop.name,
                });
                setSaveNotice(
                  saved
                    ? `Saved ${match.route.busNumber} to your favourite routes.`
                    : `Removed ${match.route.busNumber} from favourites.`
                );
              } catch (err) {
                setSaveNotice(
                  err instanceof Error
                    ? err.message
                    : 'Please log in to save favourite routes.'
                );
              }
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isFav
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark
              className="w-3.5 h-3.5"
              fill={isFav ? 'currentColor' : 'none'}
            />
            {isFav ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      {saveNotice && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
          <span>{saveNotice}</span>
          <div className="flex items-center gap-3">
            {!user && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3 py-1 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800"
              >
                Log In / Sign Up
              </button>
            )}
            <button
              type="button"
              onClick={() => setSaveNotice(null)}
              className="text-blue-700 font-semibold hover:underline"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Unofficial BMTC GTFS Attribution & Disclaimer */}
      <GtfsDatasetBanner
        lastUpdated={lastUpdatedDate}
        contextText="Arrival times and route paths are derived from static BMTC GTFS timetables (unofficial dataset). Schedules are indicative and should be independently verified."
      />

      {/* Quick Route Switcher */}
      {allRoutes.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap pl-1 shrink-0">
            Featured BMTC:
          </span>
          {allRoutes.map((route) => {
            const active = route.routeId === match.route.routeId;
            return (
              <button
                key={route.routeId}
                type="button"
                onClick={() => onSelectRoute(route)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl font-mono text-xs font-bold whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {route.busNumber}
              </button>
            );
          })}
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Scheduled Arrival Card + Live GPS Status + GTFS Route Map */}
        <div className="lg:col-span-7 space-y-5">
          {/* Prominent Scheduled Arrival Card */}
          <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Next Scheduled Arrival at {match.boardingStop.name}
                  {match.boardingStop.nameKn
                    ? ` (${match.boardingStop.nameKn})`
                    : ''}
                </p>
                <div className="flex items-baseline gap-3 mt-1.5">
                  <span className="font-mono text-4xl sm:text-5xl font-bold text-blue-700 tracking-tight">
                    {match.isNextDaySchedule
                      ? 'Tomorrow'
                      : `${match.minutesUntilArrival} min`}
                  </span>
                  <span className="font-mono text-lg sm:text-xl font-semibold text-slate-900">
                    ({match.scheduledArrivalTime})
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-2">
                <StatusIndicator
                  status={match.status}
                  delayMinutes={match.delayMinutes}
                  size="lg"
                />
                <span className="font-mono text-[11px] font-semibold text-slate-500">
                  {lastUpdatedLabel}
                </span>
              </div>
            </div>

            {/* Schedule, Fare & Frequency Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100">
              <div className="bg-slate-50 rounded-2xl p-3.5">
                <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Upcoming At Stop
                </p>
                <p className="font-mono text-xs font-bold text-slate-900 mt-1 leading-relaxed">
                  {match.upcomingDeparturesAtStop.slice(0, 3).join(', ')}
                </p>
              </div>

              <div className="bg-slate-50 rounded-2xl p-3.5">
                <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-blue-700" />
                  Indicative Fare (GTFS)
                </p>
                <p className="font-mono text-base font-bold text-slate-900 mt-1">
                  ₹{match.route.minFareInr} – ₹{match.route.maxFareInr}
                </p>
              </div>

              <div className="bg-slate-50 rounded-2xl p-3.5">
                <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-emerald-600" />
                  Service Calendar
                </p>
                <p className="text-xs font-bold text-slate-900 mt-1 leading-snug">
                  {match.route.scheduleDaysLabel} · {match.route.departuresMinutes.length} trips/day
                </p>
              </div>
            </div>

            {/* Admin Notes if any */}
            {match.adminNotes.length > 0 && (
              <div className="space-y-2">
                {match.adminNotes.map((upd) => (
                  <div
                    key={upd.id}
                    className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-blue-950"
                  >
                    <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">{upd.title}</p>
                      <p className="text-blue-900 mt-0.5 leading-relaxed">
                        {upd.note}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Honest Live GPS Status Strip (No Fake Data) */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-start gap-3">
              <Radio className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 leading-relaxed">
                <span className="font-bold text-slate-900">
                  {liveTracking.statusLabel}:{' '}
                </span>
                {liveTracking.message}
              </div>
            </div>

            {/* Find Another Bus CTA */}
            <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Compare alternative BMTC routes serving this corridor.
              </p>
              <button
                type="button"
                onClick={onFindAnotherBus}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Route className="w-4 h-4" />
                Find Another Bus
              </button>
            </div>
          </section>

          {/* Interactive GTFS Route Shape Map */}
          <BmtcRouteMap
            prediction={prediction}
            userLocation={userLocation}
            selectedBoardingStop={match.boardingStop.name}
            selectedDestinationStop={match.destinationStop.name}
            heightClass="h-72 sm:h-80"
          />
        </div>

        {/* Right: Complete Route Timetable & Stops */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Route Stops &amp; Timetable
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {upcomingStops.length} stops along route {match.route.busNumber}
              </p>
            </div>
            <GtfsDatasetBanner compact />
          </div>

          <ol className="relative space-y-0 max-h-[640px] overflow-y-auto pr-1">
            {upcomingStops.map((item, idx) => {
              const isLast = idx === upcomingStops.length - 1;
              return (
                <li
                  key={`${item.stop.stopId}_${idx}`}
                  className="relative pl-7 pb-5 last:pb-0"
                >
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-[9px] top-4 bottom-0 w-0.5 ${
                        item.status === 'BEFORE_BOARDING'
                          ? 'bg-slate-200'
                          : 'bg-blue-200'
                      }`}
                    />
                  )}

                  {/* Timeline Node */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1 w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      item.isBoardingStop
                        ? 'bg-emerald-600 border-emerald-200'
                        : item.isDestinationStop
                          ? 'bg-slate-900 border-slate-300'
                          : item.status === 'BEFORE_BOARDING'
                            ? 'bg-slate-100 border-slate-300'
                            : 'bg-white border-blue-600'
                    }`}
                  />

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-sm leading-snug ${
                          item.isBoardingStop || item.isDestinationStop
                            ? 'font-bold text-slate-900'
                            : item.status === 'BEFORE_BOARDING'
                              ? 'font-medium text-slate-500'
                              : 'font-semibold text-slate-800'
                        }`}
                      >
                        {item.stop.name}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {item.stop.nameKn ? `${item.stop.nameKn} · ` : ''}
                        {item.isBoardingStop
                          ? 'Your Boarding Stop'
                          : item.isDestinationStop
                            ? 'Your Destination'
                            : item.status === 'BEFORE_BOARDING'
                              ? 'Earlier stop'
                              : 'Scheduled stop'}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-xs font-bold ${
                          item.status === 'BEFORE_BOARDING'
                            ? 'text-slate-500'
                            : 'text-slate-900'
                        }`}
                      >
                        {item.scheduledTime}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
};
