import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CommuterType,
  FavouriteRoute,
  RecentJourney,
  UserProfile,
} from '../types/transit';

// Validation constants synchronized verbatim with firebase-blueprint.json
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const MAX_DISPLAY_NAME = 80;
const MAX_EMAIL = 254;
const MAX_STOP_NAME = 120;
const MAX_BUS_NUMBER = 24;
const MAX_ROUTE_NAME = 120;
const MAX_ROUTE_ID = 64;

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function sanitizeId(value: string, maxLen = 128): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 && ID_PATTERN.test(cleaned) ? cleaned : 'item_1';
}

export async function ensureUserProfile(
  user: User,
  preferredCommuterType: CommuterType = 'daily',
  preferredDisplayName?: string
): Promise<UserProfile | null> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    return existingSnap.data() as UserProfile;
  }

  // Only verified accounts can write per Firestore security rules
  if (!user.emailVerified) {
    return {
      uid: user.uid,
      displayName: clampStr(preferredDisplayName || user.displayName || 'Bangalore Commuter', MAX_DISPLAY_NAME),
      email: clampStr(user.email || '', MAX_EMAIL),
      commuterType: preferredCommuterType,
    };
  }

  const safeName = clampStr(
    preferredDisplayName || user.displayName || user.email?.split('@')[0] || 'Commuter',
    MAX_DISPLAY_NAME
  );
  const safeEmail = clampStr(user.email || 'commuter@smartbus.local', MAX_EMAIL);

  const payload = {
    uid: sanitizeId(user.uid),
    displayName: safeName,
    email: safeEmail,
    commuterType: preferredCommuterType,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid: payload.uid,
    displayName: payload.displayName,
    email: payload.email,
    commuterType: payload.commuterType,
  };
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    commuterType: CommuterType;
    homeStop?: string;
  },
  isEmailVerified: boolean
): Promise<void> {
  if (!isEmailVerified) {
    throw new Error('Please verify your email address before saving profile changes.');
  }

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const payload: Record<string, unknown> = {
    displayName: clampStr(updates.displayName || 'Commuter', MAX_DISPLAY_NAME),
    commuterType: updates.commuterType,
    homeStop: clampStr(updates.homeStop || '', MAX_STOP_NAME),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as UserProfile) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeFavourites(
  uid: string,
  onData: (favourites: FavouriteRoute[]) => void
): Unsubscribe {
  const path = `users/${uid}/favourites`;
  const q = query(
    collection(db, 'users', uid, 'favourites'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(20)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FavouriteRoute[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<FavouriteRoute, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addFavouriteRoute(
  uid: string,
  isEmailVerified: boolean,
  route: {
    routeId: string;
    busNumber: string;
    routeName: string;
    boardingStop: string;
    destinationStop: string;
  }
): Promise<void> {
  if (!isEmailVerified) {
    throw new Error('Email verification is required to save favourite routes.');
  }

  const safeRouteId = sanitizeId(route.routeId, MAX_ROUTE_ID);
  const favId = sanitizeId(`fav_${safeRouteId}`);
  const path = `users/${uid}/favourites/${favId}`;

  const payload = {
    userId: sanitizeId(uid),
    routeId: safeRouteId,
    busNumber: clampStr(route.busNumber, MAX_BUS_NUMBER),
    routeName: clampStr(route.routeName, MAX_ROUTE_NAME),
    boardingStop: clampStr(route.boardingStop, MAX_STOP_NAME),
    destinationStop: clampStr(route.destinationStop, MAX_STOP_NAME),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'favourites', favId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFavouriteRoute(
  uid: string,
  favouriteId: string,
  isEmailVerified: boolean
): Promise<void> {
  if (!isEmailVerified) {
    throw new Error('Email verification is required to manage saved routes.');
  }

  const safeFavId = sanitizeId(favouriteId);
  const path = `users/${uid}/favourites/${safeFavId}`;

  try {
    await deleteDoc(doc(db, 'users', uid, 'favourites', safeFavId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeRecentJourneys(
  uid: string,
  onData: (journeys: RecentJourney[]) => void
): Unsubscribe {
  const path = `users/${uid}/recentJourneys`;
  const q = query(
    collection(db, 'users', uid, 'recentJourneys'),
    where('userId', '==', uid),
    orderBy('searchedAt', 'desc'),
    limit(8)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RecentJourney[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<RecentJourney, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function recordRecentJourney(
  uid: string,
  isEmailVerified: boolean,
  journey: {
    busNumberQuery: string;
    boardingStop: string;
    destinationStop: string;
    usedCurrentLocation: boolean;
  }
): Promise<void> {
  if (!isEmailVerified) {
    return;
  }

  const normalizedKey = sanitizeId(
    `j_${journey.boardingStop.toLowerCase()}_${journey.destinationStop.toLowerCase()}_${journey.busNumberQuery.toLowerCase()}`,
    120
  );
  const path = `users/${uid}/recentJourneys/${normalizedKey}`;

  const payload = {
    userId: sanitizeId(uid),
    busNumberQuery: clampStr(journey.busNumberQuery, MAX_BUS_NUMBER),
    boardingStop: clampStr(journey.boardingStop, MAX_STOP_NAME),
    destinationStop: clampStr(journey.destinationStop, MAX_STOP_NAME),
    usedCurrentLocation: Boolean(journey.usedCurrentLocation),
    searchedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'recentJourneys', normalizedKey), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRecentJourney(
  uid: string,
  journeyId: string,
  isEmailVerified: boolean
): Promise<void> {
  if (!isEmailVerified) {
    return;
  }

  const safeId = sanitizeId(journeyId);
  const path = `users/${uid}/recentJourneys/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'recentJourneys', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
