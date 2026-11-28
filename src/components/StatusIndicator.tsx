import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  TrafficCone,
} from 'lucide-react';
import type { ArrivalStatusType } from '../types/transit';

export function getStatusLabel(
  status: ArrivalStatusType,
  delayMinutes: number
): string {
  switch (status) {
    case 'SCHEDULED':
      return 'Timetable Scheduled';
    case 'NO_TRIPS_REMAINING':
      return 'Next Day Schedule';
    case 'ON_TIME':
      return 'On Time';
    case 'DELAYED_5':
      return 'Delayed by 5 Minutes';
    case 'DELAYED_10':
      return 'Delayed by 10 Minutes';
    case 'DELAYED_TRAFFIC':
      return delayMinutes > 0
        ? `Delayed Due to Traffic (+${delayMinutes} min)`
        : 'Delayed Due to Traffic';
  }
}

export const StatusIndicator: React.FC<{
  status: ArrivalStatusType;
  delayMinutes: number;
  size?: 'sm' | 'lg';
}> = ({ status, delayMinutes, size = 'sm' }) => {
  const label = getStatusLabel(status, delayMinutes);

  if (status === 'SCHEDULED') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg ${
          size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <CalendarClock
          className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
        />
        <span className="whitespace-nowrap">{label}</span>
      </div>
    );
  }

  if (status === 'NO_TRIPS_REMAINING') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg ${
          size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <Clock
          className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
        />
        <span className="whitespace-nowrap">{label}</span>
      </div>
    );
  }

  if (status === 'ON_TIME') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg ${
          size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <CheckCircle2
          className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
        />
        <span className="whitespace-nowrap">{label}</span>
      </div>
    );
  }

  if (status === 'DELAYED_5') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg ${
          size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <Clock
          className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
        />
        <span className="whitespace-nowrap">{label}</span>
      </div>
    );
  }

  if (status === 'DELAYED_TRAFFIC') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 font-semibold text-orange-900 bg-orange-50 border border-orange-200 rounded-lg ${
          size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <TrafficCone
          className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
        />
        <span className="whitespace-nowrap">{label}</span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 font-semibold text-red-900 bg-red-50 border border-red-200 rounded-lg ${
        size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <AlertTriangle
        className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
      />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
};

export const GtfsDatasetBanner: React.FC<{
  compact?: boolean;
  contextText?: string;
  lastUpdated?: string;
}> = ({
  compact = false,
  contextText = 'Timetables and routes are sourced from the unofficial BMTC GTFS dataset. Schedules are indicative and should be independently verified; live GPS tracking is not connected.',
  lastUpdated,
}) => {
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tracking-wide text-slate-700 bg-slate-100 border border-slate-300 rounded px-2 py-0.5 whitespace-nowrap shrink-0">
        BMTC GTFS · TIMETABLE
      </span>
    );
  }

  return (
    <div
      role="note"
      className="flex items-start gap-2.5 bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-700"
    >
      <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
      <div className="leading-relaxed space-y-1">
        <p>
          <strong className="font-mono font-bold text-slate-900 mr-1.5">
            UNOFFICIAL BMTC GTFS
          </strong>
          {contextText}
        </p>
        <p className="text-[11px] text-slate-500">
          Dataset attribution:{' '}
          <a
            href="https://github.com/ponraghuram/bmtc-gtfs"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 font-semibold hover:underline"
          >
            github.com/ponraghuram/bmtc-gtfs
          </a>
          {lastUpdated ? ` · Updated: ${lastUpdated}` : ''}
        </p>
      </div>
    </div>
  );
};

export const DemoDataBanner = GtfsDatasetBanner;
