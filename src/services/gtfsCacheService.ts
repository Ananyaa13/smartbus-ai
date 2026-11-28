import {
  parseRawGtfsFiles,
  validateCompactBundle,
  type CompactGtfsBundle,
  type CompactShapesMap,
} from './gtfsParser';
import type { GtfsSyncMeta } from '../types/transit';

const DB_NAME = 'smartbus_bmtc_gtfs_db';
const DB_VERSION = 1;
const STORE_NAME = 'gtfs_cache';
const KEY_CORE = 'core_bundle_v1';
const KEY_SHAPES = 'shapes_map_v1';
const KEY_META = 'sync_meta_v1';

interface StoredGtfsRecord<T> {
  key: string;
  value: T;
  savedAt: string;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

async function readIdb<T>(key: string): Promise<StoredGtfsRecord<T> | null> {
  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () =>
        resolve((req.result as StoredGtfsRecord<T> | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeIdb<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredGtfsRecord<T> = {
        key,
        value,
        savedAt: new Date().toISOString(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    });
  } catch {
    // Graceful no-op when IndexedDB is restricted (e.g., private browsing)
  }
}

export function buildSyncMeta(
  bundle: CompactGtfsBundle,
  originKind: GtfsSyncMeta['originKind'],
  lastSyncedAt?: string
): GtfsSyncMeta {
  return {
    sourceRepo: bundle.meta.sourceRepo,
    upstreamRepo: bundle.meta.upstreamRepo,
    agencyName: bundle.meta.agencyName,
    agencyTimezone: bundle.meta.agencyTimezone,
    feedVersion: bundle.meta.feedVersion,
    feedStartDate: bundle.meta.feedStartDate,
    feedEndDate: bundle.meta.feedEndDate,
    generatedAt: bundle.meta.generatedAt,
    lastSyncedAt: lastSyncedAt || bundle.meta.generatedAt,
    routeCount: bundle.meta.routeCount,
    patternCount: bundle.meta.patternCount,
    stopCount: bundle.meta.stopCount,
    tripCount: bundle.meta.tripCount,
    shapeCount: bundle.meta.shapeCount,
    isUnofficial: true,
    originKind,
  };
}

let inMemoryShapes: CompactShapesMap | null = null;
let shapesLoadPromise: Promise<CompactShapesMap> | null = null;

export async function loadCachedOrBundledCore(
  forceRefreshFromStatic = false
): Promise<{ bundle: CompactGtfsBundle; meta: GtfsSyncMeta }> {
  if (!forceRefreshFromStatic) {
    const cached = await readIdb<CompactGtfsBundle>(KEY_CORE);
    const cachedMeta = await readIdb<GtfsSyncMeta>(KEY_META);
    if (cached?.value) {
      try {
        const validated = validateCompactBundle(cached.value);
        const meta =
          cachedMeta?.value ??
          buildSyncMeta(validated, 'indexeddb_cache', cached.savedAt);
        return { bundle: validated, meta };
      } catch {
        // Ignore corrupted cache and fall back to static asset
      }
    }
  }

  const res = await fetch('/data/bmtc-core.json');
  if (!res.ok) {
    throw new Error(`Unable to load static BMTC GTFS data (${res.status}).`);
  }
  const raw = await res.json();
  const validated = validateCompactBundle(raw);
  const nowIso = new Date().toISOString();
  const meta = buildSyncMeta(validated, 'bundled_gtfs', nowIso);

  await writeIdb(KEY_CORE, validated);
  await writeIdb(KEY_META, meta);

  return { bundle: validated, meta };
}

export async function loadShapesMap(): Promise<CompactShapesMap> {
  if (inMemoryShapes) return inMemoryShapes;
  if (shapesLoadPromise) return shapesLoadPromise;

  shapesLoadPromise = (async () => {
    const cached = await readIdb<CompactShapesMap>(KEY_SHAPES);
    if (cached?.value && Object.keys(cached.value).length > 0) {
      inMemoryShapes = cached.value;
      return inMemoryShapes;
    }

    try {
      const res = await fetch('/data/bmtc-shapes.json');
      if (!res.ok) return {};
      const data = (await res.json()) as CompactShapesMap;
      inMemoryShapes = data;
      await writeIdb(KEY_SHAPES, data);
      return data;
    } catch {
      return {};
    }
  })();

  try {
    return await shapesLoadPromise;
  } finally {
    shapesLoadPromise = null;
  }
}

export async function getShapeCoordinates(
  shapeId: string
): Promise<[number, number][]> {
  if (!shapeId) return [];
  const shapes = await loadShapesMap();
  return shapes[shapeId] || [];
}

/**
 * Allows manual import of updated GTFS .txt files (routes.txt, stops.txt,
 * trips.txt, stop_times.txt, and optional shapes/translations/calendar/fares).
 * Preserves all user favourites & recent searches stored separately in Firestore.
 */
export async function importManualGtfsFiles(
  files: FileList,
  existingBundle?: CompactGtfsBundle
): Promise<{
  bundle: CompactGtfsBundle;
  meta: GtfsSyncMeta;
  warnings: string[];
}> {
  const fileTexts: Record<string, string> = {};
  for (let i = 0; i < files.length; i++) {
    const file = files.item(i);
    if (!file) continue;
    const baseName = file.name.split('/').pop()?.toLowerCase() || '';
    if (baseName.endsWith('.txt')) {
      fileTexts[baseName] = await file.text();
    }
  }

  const parsed = parseRawGtfsFiles(fileTexts, existingBundle);
  const nowIso = new Date().toISOString();
  const meta = buildSyncMeta(parsed.bundle, 'manual_csv_import', nowIso);

  await writeIdb(KEY_CORE, parsed.bundle);
  await writeIdb(KEY_META, meta);

  if (Object.keys(parsed.shapes).length > 0) {
    inMemoryShapes = parsed.shapes;
    await writeIdb(KEY_SHAPES, parsed.shapes);
  }

  return {
    bundle: parsed.bundle,
    meta,
    warnings: parsed.warnings,
  };
}
