import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { AdminBusUpdate, GtfsSyncMeta } from '../types/transit';

export const ADMIN_EMAIL = 'ananyaa20042010@gmail.com';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function sanitizeId(value: string, maxLen = 64): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, maxLen);
  return cleaned.length > 0 && ID_PATTERN.test(cleaned) ? cleaned : 'item_1';
}

export function isVerifiedAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export interface RemoteSyncMetaRecord {
  metaId: string;
  sourceRepo: string;
  feedVersion: string;
  routeCount: number;
  stopCount: number;
  tripCount: number;
  updatedByUid: string;
  lastSyncedAt?: { toDate?: () => Date } | string;
}

/**
 * Fetches GTFS sync metadata from Firestore once and degrades silently to null
 * if Firestore is unreachable, unconfigured, or quota-limited.
 */
export async function fetchRemoteSyncMeta(): Promise<RemoteSyncMetaRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'bmtcSyncMeta', 'current'));
    if (!snap.exists()) return null;
    return snap.data() as RemoteSyncMetaRecord;
  } catch {
    return null;
  }
}

export async function publishRemoteSyncMeta(
  user: User,
  meta: GtfsSyncMeta
): Promise<void> {
  if (!isVerifiedAdmin(user)) {
    throw new Error('Only verified administrators can update cloud GTFS sync metadata.');
  }
  const path = 'bmtcSyncMeta/current';
  const payload = {
    metaId: 'current',
    sourceRepo: clampStr(meta.sourceRepo, 200),
    feedVersion: clampStr(meta.feedVersion, 64),
    routeCount: Math.max(0, Math.min(50000, Math.round(meta.routeCount))),
    stopCount: Math.max(0, Math.min(100000, Math.round(meta.stopCount))),
    tripCount: Math.max(0, Math.min(1000000, Math.round(meta.tripCount))),
    updatedByUid: user.uid,
    lastSyncedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'bmtcSyncMeta', 'current'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

let cachedActiveUpdates: AdminBusUpdate[] | null = null;
let lastUpdatesFetchAt = 0;
const UPDATES_TTL_MS = 15 * 60 * 1000; // 15-minute client cache to minimize free-tier reads
const LOCAL_ADMIN_UPDATES_KEY = 'smartbus_admin_updates_cache_v1';

/**
 * Fetches active admin-published bus notes from Firestore using an explicit
 * `where('isActive', '==', true)` predicate matching security rules, with
 * 15-minute memory + localStorage caching and silent fallback if offline.
 */
export async function fetchActiveAdminBusUpdates(
  forceRefresh = false
): Promise<AdminBusUpdate[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedActiveUpdates &&
    now - lastUpdatesFetchAt < UPDATES_TTL_MS
  ) {
    return cachedActiveUpdates;
  }

  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_ADMIN_UPDATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          savedAt: number;
          items: AdminBusUpdate[];
        };
        if (now - parsed.savedAt < UPDATES_TTL_MS && Array.isArray(parsed.items)) {
          cachedActiveUpdates = parsed.items;
          lastUpdatesFetchAt = parsed.savedAt;
          return parsed.items;
        }
      }
    } catch {
      // Ignore invalid local cache
    }
  }

  try {
    const q = query(
      collection(db, 'adminBusUpdates'),
      where('isActive', '==', true),
      limit(30)
    );
    const snap = await getDocs(q);
    const items: AdminBusUpdate[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AdminBusUpdate, 'id'>),
    }));
    cachedActiveUpdates = items;
    lastUpdatesFetchAt = now;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          LOCAL_ADMIN_UPDATES_KEY,
          JSON.stringify({ savedAt: now, items })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    return items;
  } catch {
    return cachedActiveUpdates ?? [];
  }
}

export async function publishAdminBusUpdate(
  user: User,
  input: {
    busNumber: string;
    routeId?: string;
    title: string;
    note: string;
  }
): Promise<AdminBusUpdate> {
  if (!isVerifiedAdmin(user)) {
    throw new Error('Only verified administrators can publish route notices.');
  }

  const updateId = sanitizeId(
    `upd_${input.busNumber.toLowerCase()}_${Date.now().toString(36)}`,
    64
  );
  const path = `adminBusUpdates/${updateId}`;

  const payload: Record<string, unknown> = {
    updateId,
    busNumber: clampStr(input.busNumber, 24),
    title: clampStr(input.title, 120),
    note: clampStr(input.note, 500),
    isActive: true,
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.routeId?.trim()) {
    payload.routeId = clampStr(input.routeId, 64);
  }

  try {
    await setDoc(doc(db, 'adminBusUpdates', updateId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  cachedActiveUpdates = null;
  const created: AdminBusUpdate = {
    id: updateId,
    updateId,
    busNumber: payload.busNumber as string,
    routeId: payload.routeId as string | undefined,
    title: payload.title as string,
    note: payload.note as string,
    isActive: true,
    createdByUid: user.uid,
  };
  return created;
}

export async function archiveAdminBusUpdate(
  user: User,
  updateId: string
): Promise<void> {
  if (!isVerifiedAdmin(user)) {
    throw new Error('Only verified administrators can archive route notices.');
  }
  const safeId = sanitizeId(updateId, 64);
  const path = `adminBusUpdates/${safeId}`;
  try {
    await updateDoc(doc(db, 'adminBusUpdates', safeId), {
      isActive: false,
      updatedAt: serverTimestamp(),
    });
    cachedActiveUpdates = null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
