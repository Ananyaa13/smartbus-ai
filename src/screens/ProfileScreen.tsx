import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Loader2,
  LocateFixed,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  archiveAdminBusUpdate,
  fetchActiveAdminBusUpdates,
  isVerifiedAdmin,
  publishAdminBusUpdate,
  publishRemoteSyncMeta,
} from '../services/adminRepository';
import { transitProvider } from '../services/transitProvider';
import type {
  AdminBusUpdate,
  BusStop,
  CommuterType,
  GtfsSyncMeta,
  UserCoordinates,
} from '../types/transit';

interface ProfileScreenProps {
  allStops: BusStop[];
  gtfsMeta: GtfsSyncMeta | null;
  userLocation: UserCoordinates | null;
  onClearLocation: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onDatasetSynced: () => Promise<void>;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  allStops,
  gtfsMeta,
  userLocation,
  onClearLocation,
  onOpenAuth,
  onDatasetSynced,
}) => {
  const {
    user,
    profile,
    favourites,
    recentJourneys,
    saveProfileChanges,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
  } = useAuth();

  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [commuterType, setCommuterType] = useState<CommuterType>(
    profile?.commuterType || 'office'
  );
  const [homeStop, setHomeStop] = useState(profile?.homeStop || '');
  const [showHomeStopList, setShowHomeStopList] = useState(false);

  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Data Sync state
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Admin Bus Update state
  const isAdmin = isVerifiedAdmin(user);
  const [adminUpdates, setAdminUpdates] = useState<AdminBusUpdate[]>([]);
  const [adminBusNum, setAdminBusNum] = useState('');
  const [adminTitle, setAdminTitle] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  useEffect(() => {
    void fetchActiveAdminBusUpdates().then(setAdminUpdates);
  }, []);

  const homeStopSuggestions = useMemo(() => {
    const q = homeStop.trim().toLowerCase();
    if (!q) return allStops.slice(0, 8);
    return allStops
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.nameKn && s.nameKn.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [allStops, homeStop]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setSaving(true);
    try {
      await saveProfileChanges({
        displayName,
        commuterType,
        homeStop,
      });
      setStatusMsg({
        type: 'success',
        text: 'Profile preferences saved to your private account.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      onClearLocation();
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleRefreshBundledGtfs = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const updatedMeta = await transitProvider.refreshFromStaticCache();
      await onDatasetSynced();
      if (isAdmin && user) {
        await publishRemoteSyncMeta(user, updatedMeta);
      }
      setSyncMessage(
        `Validated & refreshed ${updatedMeta.routeCount.toLocaleString()} routes and ${updatedMeta.stopCount.toLocaleString()} stops. Your saved favourites remain untouched.`
      );
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : 'Unable to refresh GTFS dataset.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleManualFileImport = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setSyncing(true);
    setSyncMessage(null);
    try {
      const result = await transitProvider.importCustomGtfsFiles(files);
      await onDatasetSynced();
      if (isAdmin && user) {
        await publishRemoteSyncMeta(user, result.meta);
      }
      const warnSuffix =
        result.warnings.length > 0 ? ` (${result.warnings[0]})` : '';
      setSyncMessage(
        `Imported ${result.meta.routeCount.toLocaleString()} routes and ${result.meta.stopCount.toLocaleString()} stops locally${warnSuffix}. Saved user favourites preserved.`
      );
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : 'GTFS import validation failed.'
      );
    } finally {
      setSyncing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePublishAdminUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setAdminFeedback(null);
    setAdminSubmitting(true);
    try {
      await publishAdminBusUpdate(user, {
        busNumber: adminBusNum,
        title: adminTitle,
        note: adminNote,
      });
      setAdminBusNum('');
      setAdminTitle('');
      setAdminNote('');
      const refreshed = await fetchActiveAdminBusUpdates(true);
      setAdminUpdates(refreshed);
      setAdminFeedback('Published bus update to Firestore.');
    } catch (err) {
      setAdminFeedback(
        err instanceof Error ? err.message : 'Failed to publish update.'
      );
    } finally {
      setAdminSubmitting(false);
    }
  };

  const handleArchiveAdminUpdate = async (updateId: string) => {
    if (!user || !isAdmin) return;
    try {
      await archiveAdminBusUpdate(user, updateId);
      const refreshed = await fetchActiveAdminBusUpdates(true);
      setAdminUpdates(refreshed);
    } catch (err) {
      setAdminFeedback(
        err instanceof Error ? err.message : 'Failed to remove update.'
      );
    }
  };

  const lastSyncedStr = gtfsMeta
    ? new Date(gtfsMeta.lastSyncedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Loading...';

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          {user ? 'Commuter Profile & Data Settings' : 'Guest Session & Data Settings'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {user
            ? 'Manage your SmartBus AI account, location privacy, and BMTC GTFS schedule data.'
            : 'You have full access to BMTC schedules, bilingual stop search, and GPS stops as a guest.'}
        </p>
      </div>

      {/* Guest Card OR Signed-in Account Form */}
      {!user ? (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-slate-900">
                Browsing as Guest
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Creating an account is completely optional. Log in or sign up only if you want to save favourite BMTC routes and sync your commuter profile across devices.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50"
            >
              Log In
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <UserIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {user?.email || 'Signed-in Account'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user?.emailVerified
                    ? 'Email verified · Cloud sync enabled'
                    : 'Email unverified · Verify to sync changes'}
                </p>
              </div>
            </div>

            {!user?.emailVerified && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void resendVerificationEmail()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
                >
                  Resend
                </button>
                <button
                  type="button"
                  onClick={() => void refreshAuthUser()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  Check
                </button>
              </div>
            )}
          </div>

          {statusMsg && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border border-red-200 text-red-900'
              }`}
            >
              {statusMsg.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="relative">
              <label
                htmlFor="profile-home-stop"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Preferred Home Boarding Stop
              </label>
              <input
                id="profile-home-stop"
                type="text"
                maxLength={120}
                value={homeStop}
                onFocus={() => setShowHomeStopList(true)}
                onBlur={() => setTimeout(() => setShowHomeStopList(false), 160)}
                onChange={(e) => {
                  setHomeStop(e.target.value);
                  setShowHomeStopList(true);
                }}
                placeholder="Search English or ಕನ್ನಡ stop"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {showHomeStopList && homeStopSuggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                  {homeStopSuggestions.map((s) => (
                    <button
                      key={s.stopId}
                      type="button"
                      onMouseDown={() => {
                        setHomeStop(s.name);
                        setShowHomeStopList(false);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 border-b border-slate-100 last:border-b-0 text-xs"
                    >
                      <p className="font-semibold text-slate-900 truncate">
                        {s.name}
                      </p>
                      {s.nameKn && (
                        <p className="text-[11px] text-slate-500 truncate">
                          {s.nameKn}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Commuter Type
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl max-w-md">
              {(
                [
                  { id: 'student', label: 'Student' },
                  { id: 'office', label: 'Office' },
                  { id: 'daily', label: 'Daily Rider' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCommuterType(opt.id)}
                  className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors ${
                    commuterType === opt.id
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <p className="text-xs text-slate-500">
              {favourites.length} favourite routes · {recentJourneys.length}{' '}
              recent searches
            </p>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 inline-flex items-center gap-2 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* BMTC GTFS Data Synchronisation & Attribution */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                BMTC GTFS Dataset &amp; Local Sync
              </h2>
              <p className="text-xs text-slate-500">
                Cached locally in IndexedDB to avoid unnecessary database reads
              </p>
            </div>
          </div>
          <a
            href="https://github.com/ponraghuram/bmtc-gtfs"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
          >
            ponraghuram/bmtc-gtfs
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {gtfsMeta && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-50 rounded-2xl p-3">
              <p className="text-[11px] text-slate-500">Routes</p>
              <p className="font-mono text-base font-bold text-slate-900 mt-0.5">
                {gtfsMeta.routeCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-3">
              <p className="text-[11px] text-slate-500">Raw Stops</p>
              <p className="font-mono text-base font-bold text-slate-900 mt-0.5">
                {gtfsMeta.stopCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-3">
              <p className="text-[11px] text-slate-500">Trips</p>
              <p className="font-mono text-base font-bold text-slate-900 mt-0.5">
                {gtfsMeta.tripCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-3">
              <p className="text-[11px] text-slate-500">Feed Version</p>
              <p className="font-mono text-sm font-bold text-slate-900 mt-0.5 truncate">
                {gtfsMeta.feedVersion}
              </p>
            </div>
          </div>
        )}

        <p className="text-xs text-slate-600 leading-relaxed">
          Last successful update: <strong>{lastSyncedStr}</strong>. This is an unofficial static dataset; schedules are indicative and should be independently verified.
        </p>

        {syncMessage && (
          <div className="bg-blue-50 border border-blue-200 text-blue-950 rounded-xl px-4 py-2.5 text-xs">
            {syncMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleRefreshBundledGtfs()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 inline-flex items-center gap-2 disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Refresh Cached GTFS Data
          </button>

          <label className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Import Updated GTFS .txt Files
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.csv"
              onChange={(e) => void handleManualFileImport(e)}
              className="sr-only"
            />
          </label>
        </div>
      </section>

      {/* Admin Bus Info & Route Notes (Verified Admin Only) */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Admin Bus Route Updates
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Publish additional BMTC route notices or schedule notes to Firestore (Free Tier).
            </p>
          </div>

          <form onSubmit={handlePublishAdminUpdate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                maxLength={24}
                value={adminBusNum}
                onChange={(e) => setAdminBusNum(e.target.value)}
                placeholder="Bus No. (e.g. 500-D)"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
              <input
                type="text"
                required
                maxLength={120}
                value={adminTitle}
                onChange={(e) => setAdminTitle(e.target.value)}
                placeholder="Notice title"
                className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <textarea
              required
              maxLength={500}
              rows={2}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Route note, diversion, or updated frequency details..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
            />
            {adminFeedback && (
              <p className="text-xs text-blue-800 font-medium">{adminFeedback}</p>
            )}
            <button
              type="submit"
              disabled={adminSubmitting}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              {adminSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Publish Route Update
            </button>
          </form>

          {adminUpdates.length > 0 && (
            <div className="divide-y divide-slate-100 pt-2">
              {adminUpdates.map((upd) => (
                <div
                  key={upd.id}
                  className="py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      <span className="font-mono text-blue-700 mr-1.5">
                        {upd.busNumber}
                      </span>
                      {upd.title}
                    </p>
                    <p className="text-slate-600 mt-0.5">{upd.note}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Archive update"
                    onClick={() => void handleArchiveAdminUpdate(upd.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Location Privacy & Zero-Cost Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <h2 className="font-display text-sm font-bold text-slate-900">
              Location Privacy
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Device GPS is accessed only on demand when you tap &quot;Use My Location&quot;. Coordinates remain in local memory for stop matching and are never stored in Firestore.
          </p>
          {userLocation ? (
            <div className="bg-slate-50 rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="text-[11px] text-slate-700">
                <p className="font-semibold flex items-center gap-1">
                  <LocateFixed className="w-3.5 h-3.5 text-sky-600" />
                  Session GPS active
                </p>
                <p className="font-mono mt-0.5">
                  {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClearLocation}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Clear
              </button>
            </div>
          ) : (
            <p className="text-[11px] font-medium text-slate-500">
              No active GPS coordinates stored in session.
            </p>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-700" />
            <h2 className="font-display text-sm font-bold text-slate-900">
              Zero-Cost Architecture
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Active Provider: <strong>{transitProvider.providerName}</strong>. Static GTFS schedules and SVG route maps run locally without paid maps, AI, or billing upgrades.
          </p>
        </section>
      </div>

      {/* Logout / Exit Guest */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {user ? 'Sign Out' : 'Exit Guest Session'}
          </p>
          <p className="text-xs text-slate-500">
            {user
              ? 'End your current session on this device.'
              : 'Return to the SmartBus AI welcome screen.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-100 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <LogOut className="w-4 h-4" />
          {loggingOut
            ? 'Exiting...'
            : user
              ? 'Log Out'
              : 'Back to Welcome'}
        </button>
      </div>
    </div>
  );
};
