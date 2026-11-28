import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../services/firebase';
import {
  addFavouriteRoute,
  deleteRecentJourney,
  ensureUserProfile,
  recordRecentJourney,
  removeFavouriteRoute,
  subscribeFavourites,
  subscribeRecentJourneys,
  subscribeUserProfile,
  updateUserProfile,
} from '../services/userRepository';
import type {
  CommuterType,
  FavouriteRoute,
  RecentJourney,
  UserProfile,
} from '../types/transit';

const GUEST_FAVS_KEY = 'smartbus_guest_favourites_v1';
const GUEST_RECENTS_KEY = 'smartbus_guest_recents_v1';

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

interface AuthContextValue {
  user: User | null;
  isGuest: boolean;
  profile: UserProfile | null;
  favourites: FavouriteRoute[];
  recentJourneys: RecentJourney[];
  loading: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    commuterType: CommuterType;
  }) => Promise<{ verificationSent: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
  saveProfileChanges: (updates: {
    displayName: string;
    commuterType: CommuterType;
    homeStop?: string;
  }) => Promise<void>;
  toggleFavourite: (route: {
    routeId: string;
    busNumber: string;
    routeName: string;
    boardingStop: string;
    destinationStop: string;
  }) => Promise<boolean>;
  logJourneySearch: (journey: {
    busNumberQuery: string;
    boardingStop: string;
    destinationStop: string;
    usedCurrentLocation: boolean;
  }) => Promise<void>;
  removeRecentJourney: (journeyId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [favourites, setFavourites] = useState<FavouriteRoute[]>([]);
  const [recentJourneys, setRecentJourneys] = useState<RecentJourney[]>([]);
  const [guestFavourites, setGuestFavourites] = useState<FavouriteRoute[]>(() =>
    readLocalList<FavouriteRoute>(GUEST_FAVS_KEY)
  );
  const [guestRecentJourneys, setGuestRecentJourneys] = useState<
    RecentJourney[]
  >(() => readLocalList<RecentJourney>(GUEST_RECENTS_KEY));
  const [loading, setLoading] = useState(true);
  const lastLoggedKeyRef = useRef<string>('');

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;
    let unsubFavs: (() => void) | undefined;
    let unsubRecent: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      unsubProfile?.();
      unsubFavs?.();
      unsubRecent?.();

      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        setFavourites([]);
        setRecentJourneys([]);
        setLoading(false);
        return;
      }

      setIsGuest(false);

      try {
        const ensured = await ensureUserProfile(currentUser);
        if (ensured) {
          setProfile(ensured);
        }

        unsubProfile = subscribeUserProfile(currentUser.uid, (p) => {
          if (p) setProfile(p);
        });
        unsubFavs = subscribeFavourites(currentUser.uid, (items) => {
          setFavourites(items);
        });
        unsubRecent = subscribeRecentJourneys(currentUser.uid, (items) => {
          setRecentJourneys(items);
        });
      } catch (err) {
        console.error('Failed to sync user profile:', err);
      } finally {
        setLoading(false);
      }
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
      unsubFavs?.();
      unsubRecent?.();
    };
  }, []);

  const enterGuestMode = () => {
    setIsGuest(true);
  };

  const exitGuestMode = () => {
    setIsGuest(false);
  };

  const signInWithGoogle = async () => {
    const result = await signInWithPopup(auth, googleProvider);
    await ensureUserProfile(result.user);
  };

  const signInWithEmail = async (email: string, password: string) => {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    await ensureUserProfile(result.user);
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    displayName: string;
    commuterType: CommuterType;
  }): Promise<{ verificationSent: boolean }> => {
    const cred = await createUserWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password
    );
    await updateProfile(cred.user, {
      displayName: params.displayName.trim(),
    });
    let verificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    const ensured = await ensureUserProfile(
      cred.user,
      params.commuterType,
      params.displayName.trim()
    );
    if (ensured) setProfile(ensured);
    return { verificationSent };
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const refreshAuthUser = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser({ ...refreshed } as User);
    if (refreshed.emailVerified) {
      await ensureUserProfile(refreshed);
    }
  };

  const logout = async () => {
    setIsGuest(false);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const saveProfileChanges = async (updates: {
    displayName: string;
    commuterType: CommuterType;
    homeStop?: string;
  }) => {
    if (!user) {
      throw new Error('Please log in or sign up to sync profile preferences.');
    }
    await updateUserProfile(user.uid, updates, user.emailVerified);
  };

  const toggleFavourite = async (route: {
    routeId: string;
    busNumber: string;
    routeName: string;
    boardingStop: string;
    destinationStop: string;
  }): Promise<boolean> => {
    // Allow zero-cost local browser persistence when browsing as Guest
    if (!user) {
      const exists = guestFavourites.some((f) => f.routeId === route.routeId);
      let next: FavouriteRoute[];
      if (exists) {
        next = guestFavourites.filter((f) => f.routeId !== route.routeId);
      } else {
        next = [
          {
            id: `guest_fav_${route.routeId}`,
            userId: 'guest',
            routeId: route.routeId,
            busNumber: route.busNumber,
            routeName: route.routeName,
            boardingStop: route.boardingStop,
            destinationStop: route.destinationStop,
          },
          ...guestFavourites,
        ].slice(0, 20);
      }
      setGuestFavourites(next);
      writeLocalList(GUEST_FAVS_KEY, next);
      return !exists;
    }

    const existing = favourites.find((f) => f.routeId === route.routeId);
    if (existing) {
      await removeFavouriteRoute(user.uid, existing.id, user.emailVerified);
      return false;
    } else {
      await addFavouriteRoute(user.uid, user.emailVerified, route);
      return true;
    }
  };

  const logJourneySearch = async (journey: {
    busNumberQuery: string;
    boardingStop: string;
    destinationStop: string;
    usedCurrentLocation: boolean;
  }) => {
    const dedupKey = `${journey.boardingStop.toLowerCase()}|${journey.destinationStop.toLowerCase()}|${journey.busNumberQuery.toLowerCase()}`;

    if (!user) {
      const guestId = `guest_${dedupKey}`;
      setGuestRecentJourneys((prev) => {
        const filtered = prev.filter((item) => item.id !== guestId);
        const next = [
          {
            id: guestId,
            userId: 'guest',
            busNumberQuery: journey.busNumberQuery,
            boardingStop: journey.boardingStop,
            destinationStop: journey.destinationStop,
            usedCurrentLocation: journey.usedCurrentLocation,
          },
          ...filtered,
        ].slice(0, 8);
        writeLocalList(GUEST_RECENTS_KEY, next);
        return next;
      });
      return;
    }

    // Skip redundant consecutive Firestore writes to conserve free-tier quota
    if (lastLoggedKeyRef.current === dedupKey) return;
    lastLoggedKeyRef.current = dedupKey;

    try {
      await recordRecentJourney(user.uid, user.emailVerified, journey);
    } catch (err) {
      console.warn('Recent journey sync skipped:', err);
    }
  };

  const removeRecentJourney = async (journeyId: string) => {
    if (!user) {
      setGuestRecentJourneys((prev) => {
        const next = prev.filter((item) => item.id !== journeyId);
        writeLocalList(GUEST_RECENTS_KEY, next);
        return next;
      });
      return;
    }
    await deleteRecentJourney(user.uid, journeyId, user.emailVerified);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        profile,
        favourites: user ? favourites : guestFavourites,
        recentJourneys: user ? recentJourneys : guestRecentJourneys,
        loading,
        enterGuestMode,
        exitGuestMode,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
        saveProfileChanges,
        toggleFavourite,
        logJourneySearch,
        removeRecentJourney,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
