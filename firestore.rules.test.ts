/**
 * Phase 0 Security Rules Verification Spec for SmartBus AI
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules.
 *
 * Designed for execution with @firebase/rules-unit-testing against the Firestore Emulator.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  actorUid: string | null;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-User Profile Read',
    actorUid: 'user_bob',
    emailVerified: true,
    operation: 'get',
    path: 'users/user_alice',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Profile Collection Scrape',
    actorUid: 'user_bob',
    emailVerified: true,
    operation: 'list',
    path: 'users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'UID Spoofing on Profile Create',
    actorUid: 'user_bob',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_bob',
    payload: {
      uid: 'user_alice',
      displayName: 'Bob',
      email: 'bob@example.com',
      commuterType: 'office',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Profile',
    actorUid: 'user_alice',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_alice',
    payload: {
      uid: 'user_alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      commuterType: 'student',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Client-Forged Timestamp on Profile Create',
    actorUid: 'user_alice',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_alice',
    payload: {
      uid: 'user_alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      commuterType: 'student',
      createdAt: new Date(0),
      updatedAt: new Date(0),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Unverified Email Write',
    actorUid: 'user_alice',
    emailVerified: false,
    operation: 'create',
    path: 'users/user_alice',
    payload: {
      uid: 'user_alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      commuterType: 'student',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'ID Poisoning with Invalid Characters',
    actorUid: 'user_alice',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_alice/favourites/bad$id!with*chars',
    payload: {
      userId: 'user_alice',
      routeId: 'route_500d',
      busNumber: '500D',
      routeName: 'Silk Board to Hebbal',
      boardingStop: 'Silk Board',
      destinationStop: 'Marathahalli',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Cross-User Favourite Injection',
    actorUid: 'user_bob',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_alice/favourites/fav_1',
    payload: {
      userId: 'user_bob',
      routeId: 'route_500d',
      busNumber: '500D',
      routeName: 'Silk Board to Hebbal',
      boardingStop: 'Silk Board',
      destinationStop: 'Marathahalli',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Orphaned Favourite Without Parent Profile',
    actorUid: 'user_orphan',
    emailVerified: true,
    operation: 'create',
    path: 'users/user_orphan/favourites/fav_1',
    payload: {
      userId: 'user_orphan',
      routeId: 'route_500d',
      busNumber: '500D',
      routeName: 'Silk Board to Hebbal',
      boardingStop: 'Silk Board',
      destinationStop: 'Marathahalli',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Non-Admin AdminBusUpdate Tampering',
    actorUid: 'user_alice',
    emailVerified: true,
    operation: 'create',
    path: 'adminBusUpdates/upd_fake',
    payload: {
      updateId: 'upd_fake',
      busNumber: '500-D',
      title: 'Fake Notice',
      note: 'Unauthorized override',
      isActive: true,
      createdByUid: 'user_alice',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Unverified Admin Email Spoofing',
    actorUid: 'user_spoof',
    emailVerified: false,
    operation: 'create',
    path: 'bmtcSyncMeta/current',
    payload: {
      metaId: 'current',
      sourceRepo: 'https://evil.example',
      feedVersion: '999',
      routeCount: 1,
      stopCount: 1,
      tripCount: 1,
      updatedByUid: 'user_spoof',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unpredicated AdminBusUpdate List Scrape',
    actorUid: 'user_alice',
    emailVerified: true,
    operation: 'list',
    path: 'adminBusUpdates',
    expected: 'PERMISSION_DENIED',
  },
];
