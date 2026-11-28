import React, { useState } from 'react';
import { ArrowRight, Bus, Clock, LocateFixed, Route, ShieldCheck } from 'lucide-react';
import { SmartBusLogo } from '../components/SmartBusLogo';

interface WelcomeScreenProps {
  onContinueAsGuest: () => void;
  onNavigateAuth: (mode: 'login' | 'signup') => void;
  onGoogleSignIn: () => Promise<void>;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onContinueAsGuest,
  onNavigateAuth,
  onGoogleSignIn,
}) => {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in was canceled.';
      setError(msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Compact Header */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-5 flex items-center justify-between gap-6">
        <SmartBusLogo size="md" />
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateAuth('login')}
            className="min-h-[44px] px-3.5 sm:px-4 py-2 text-sm font-semibold text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap"
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => onNavigateAuth('signup')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors shadow-sm whitespace-nowrap"
          >
            Sign Up
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Hero Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Bengaluru BMTC GTFS Transit Companion · Free &amp; Open Timetable
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-[1.12]">
              Smarter Journeys. Less Waiting.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Built for Bangalore students and office commuters. Search 4,100+ BMTC routes in English or Kannada, inspect scheduled bus timetables and fares, and compare alternative corridors.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {/* Primary & Secondary Actions */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
              >
                Continue as Guest
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
              >
                Login / Sign Up
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={googleLoading}
                className="min-h-[40px] px-1 py-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 transition-colors inline-flex items-center gap-2 disabled:opacity-60"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                {googleLoading
                  ? 'Signing in with Google...'
                  : 'Or continue with Google to save favourite routes'}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 flex items-center gap-2 pt-1">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
            Search BMTC schedules, English &amp; Kannada stops &amp; GPS immediately · Login optional.
          </p>
        </div>

        {/* Right Preview Card */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Outer Ring Road · BMTC GTFS
                </p>
                <p className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  500-D · Silk Board ⇔ Hebbala
                </p>
              </div>
              <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-300 rounded px-2 py-0.5 whitespace-nowrap">
                GTFS DATA
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Real BMTC Route Timetables
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Check stop-by-stop scheduled departure times, fare ranges, and service days across Bengaluru corridors.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Route className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    English &amp; Kannada Stop Search
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Type stops in English or Kannada (e.g. ಕೆಂಪೇಗೌಡ ಬಸ್ ನಿಲ್ದಾಣ) and view mapped GTFS route paths.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <LocateFixed className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    On-Demand Nearby Stop Finder
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Use device GPS on demand to identify nearby BMTC stops and see which routes pass through them.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Bus className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Transparent Static Schedule Notice
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Powered by the unofficial{' '}
                    <span className="font-mono">ponraghuram/bmtc-gtfs</span>{' '}
                    dataset. Timetables are indicative; live GPS is kept off until an authorised feed is linked.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
