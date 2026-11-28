import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Bus,
  Info,
  Loader2,
  MapPin,
  SearchX,
} from 'lucide-react';
import {
  GtfsDatasetBanner,
  StatusIndicator,
} from '../components/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import type { BusSearchMatch, GtfsSyncMeta, JourneyQuery } from '../types/transit';

interface BusSelectionScreenProps {
  query: JourneyQuery;
  matches: BusSearchMatch[];
  gtfsMeta: GtfsSyncMeta | null;
  loading: boolean;
  isAlternativeView?: boolean;
  onBack: () => void;
  onTrackBus: (match: BusSearchMatch) => void;
  onBrowseAllDemoRoutes: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type FilterTab = 'all' | 'ac' | 'ordinary';

export const BusSelectionScreen: React.FC<BusSelectionScreenProps> = ({
  query,
  matches,
  gtfsMeta,
  loading,
  isAlternativeView = false,
  onBack,
  onTrackBus,
  onBrowseAllDemoRoutes,
  onOpenAuth,
}) => {
  const { user, favourites, toggleFavourite } = useAuth();
  const [filter, setFilter] = useState<FilterTab>('all');
  const [favNotice, setFavNotice] = useState<string | null>(null);

  const filteredMatches = useMemo(() => {
    if (filter === 'ac') {
      return matches.filter(
        (m) =>
          m.route.serviceType === 'AC Vajra' ||
          m.route.serviceType === 'Vayu Vajra Airport'
      );
    }
    if (filter === 'ordinary') {
      return matches.filter(
        (m) =>
          m.route.serviceType === 'BMTC Ordinary / Express' ||
          m.route.serviceType === 'Metro Feeder'
      );
    }
    return matches;
  }, [matches, filter]);

  const handleToggleFav = async (match: BusSearchMatch) => {
    setFavNotice(null);
    try {
      const saved = await toggleFavourite({
        routeId: match.route.routeId,
        busNumber: match.route.busNumber,
        routeName: match.route.routeName,
        boardingStop: match.boardingStop.name,
        destinationStop: match.destinationStop.name,
      });
      setFavNotice(
        saved
          ? `Saved ${match.route.busNumber} to your favourite routes.`
          : `Removed ${match.route.busNumber} from favourites.`
      );
    } catch (err) {
      setFavNotice(
        err instanceof Error ? err.message : 'Could not update favourites.'
      );
    }
  };

  const lastUpdatedLabel = gtfsMeta
    ? new Date(gtfsMeta.lastSyncedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : undefined;

  return (
    <div className="space-y-5">
      {/* Header & Back */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:text-blue-700 hover:border-blue-300 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {isAlternativeView ? 'Alternative BMTC Buses' : 'Matching BMTC Buses'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {query.boardingStop || 'Any Start'} →{' '}
              {query.destinationStop || 'Any Destination'}
              {query.busNumber ? ` · Filter: ${query.busNumber}` : ''}
            </p>
          </div>
        </div>

        <GtfsDatasetBanner compact />
      </div>

      <GtfsDatasetBanner
        lastUpdated={lastUpdatedLabel}
        contextText="Scheduled timings below come from static BMTC GTFS stop_times.txt and calendar.txt. Schedules are indicative and should be independently verified; live bus GPS is not connected."
      />

      {favNotice && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
          <span>{favNotice}</span>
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
              onClick={() => setFavNotice(null)}
              className="text-blue-700 font-semibold hover:underline"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      {matches.length > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(
              [
                { id: 'all', label: `All (${matches.length})` },
                { id: 'ac', label: 'AC / Airport' },
                { id: 'ordinary', label: 'Ordinary / Feeder' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <p className="text-xs text-slate-500">
            Sorted by relevance &amp; next scheduled departure (IST)
          </p>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-12 flex flex-col items-center justify-center text-center">
          <Loader2 className="w-7 h-7 text-blue-700 animate-spin" />
          <p className="text-sm font-semibold text-slate-900 mt-3">
            Searching BMTC GTFS routes...
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Checking stop sequences and scheduled departure timetables
          </p>
        </div>
      ) : filteredMatches.length === 0 ? (
        /* Empty State */
        <div className="bg-white border border-slate-200 rounded-3xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <SearchX className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="font-display text-lg font-bold text-slate-900">
              No matching direct BMTC routes found
            </h2>
            <p className="text-sm text-slate-600">
              {filter !== 'all'
                ? 'Try switching the filter back to "All" to see every matching BMTC service.'
                : 'No single direct route connects those exact stops in the unofficial dataset. Try picking suggested stop names or browsing major BMTC corridors.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {filter !== 'all' ? (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Show All Matches
              </button>
            ) : (
              <button
                type="button"
                onClick={onBrowseAllDemoRoutes}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Browse Featured BMTC Routes
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Modify Search
            </button>
          </div>
        </div>
      ) : (
        /* Bus Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMatches.map((match) => {
            const isFav = favourites.some(
              (f) => f.routeId === match.route.routeId
            );

            return (
              <article
                key={match.route.routeId}
                className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors"
              >
                <div className="space-y-3.5">
                  {/* Card Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="px-3 py-2 rounded-xl bg-blue-700 text-white font-mono text-sm font-bold shrink-0">
                        {match.route.busNumber}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-bold text-slate-900 truncate">
                          {match.route.routeName}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {match.route.serviceType} · ₹{match.route.minFareInr}–₹
                          {match.route.maxFareInr} · ~Every{' '}
                          {match.route.frequencyMinutes} min
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={
                        isFav ? 'Remove from favourites' : 'Save to favourites'
                      }
                      onClick={() => void handleToggleFav(match)}
                      className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                        isFav
                          ? 'bg-blue-50 border-blue-200 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-400 hover:text-blue-700'
                      }`}
                    >
                      <Bookmark
                        className="w-4 h-4"
                        fill={isFav ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>

                  {/* Origin / Destination / Boarding */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span className="truncate">
                        <strong className="text-slate-900">Direction:</strong>{' '}
                        {match.route.origin} → {match.route.destination}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 text-slate-700">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        Board at <strong>{match.boardingStop.name}</strong>
                        {match.boardingStop.nameKn
                          ? ` (${match.boardingStop.nameKn})`
                          : ''}{' '}
                        → Drop at <strong>{match.destinationStop.name}</strong> (
                        {match.stopsBetweenCount}{' '}
                        {match.stopsBetweenCount === 1 ? 'stop' : 'stops'})
                      </span>
                    </div>
                  </div>

                  {/* Admin Note Preview if published */}
                  {match.adminNotes.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-2 text-[11px] text-blue-950 flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                      <p className="line-clamp-2">
                        <strong>Admin Update:</strong> {match.adminNotes[0].title} —{' '}
                        {match.adminNotes[0].note}
                      </p>
                    </div>
                  )}

                  {/* Times & Status */}
                  <div className="flex items-end justify-between gap-3 pt-1">
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-slate-500">
                        Next Scheduled Bus (GTFS)
                      </p>
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-2xl font-bold text-slate-900">
                          {match.isNextDaySchedule
                            ? 'Tomorrow'
                            : `${match.minutesUntilArrival} min`}
                        </span>
                        <span className="font-mono text-xs font-semibold text-blue-700">
                          {match.scheduledArrivalTime}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        Next times: {match.upcomingDeparturesAtStop.slice(0, 3).join(' · ')}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <StatusIndicator
                        status={match.status}
                        delayMinutes={match.delayMinutes}
                      />
                      <span className="font-mono text-[10px] font-semibold text-slate-500">
                        {match.route.scheduleDaysLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Button */}
                <button
                  type="button"
                  onClick={() => onTrackBus(match)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2"
                >
                  <Bus className="w-4 h-4" />
                  View Timetable &amp; Route Map
                  <ArrowRight className="w-4 h-4" />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
