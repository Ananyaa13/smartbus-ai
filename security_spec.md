# SmartBus AI Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Every document path not explicitly matched is denied all reads and writes.
2. **Owner-Only PII Isolation**: `/users/{userId}` stores email and commuter profile details; only the verified owner (`request.auth.uid == userId` and `request.auth.token.email_verified == true`) can read, create, update, or delete their own document. No blanket `list` is allowed on `/users`.
3. **Master Gate on Subcollections**: `/users/{userId}/favourites/{favouriteId}` and `/users/{userId}/recentJourneys/{journeyId}` require the parent `/users/{userId}` document to exist on creation, and enforce `userId == request.auth.uid` on both reads/lists and writes.
4. **Immutable Ownership & Creation Timestamps**: `uid` / `userId` / `createdByUid` and `createdAt` cannot be modified after creation. `createdAt` / `updatedAt` / `searchedAt` / `lastSyncedAt` must strictly equal `request.time`.
5. **Strict Key & Size Boundaries**: Every write enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, ID regex `^[a-zA-Z0-9_\-]+$`, and `.size()` caps on every string.
6. **Verified Admin Gate**: Only a verified administrator (`request.auth.token.email_verified == true` AND (`request.auth.token.email == 'ananyaa20042010@gmail.com'` OR `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`)) can write `/bmtcSyncMeta`, `/adminBusUpdates`, `/bmtcRoutes`, or `/bmtcStops`.
7. **Public Non-PII Transit Reads**: `/bmtcSyncMeta/{metaId}` (single-document `get` only), `/adminBusUpdates/{updateId}` (`isActive == true`), `/bmtcRoutes/{routeId}` (`isActive == true`), and `/bmtcStops/{stopId}` (`isActive == true`) contain zero PII and enforce explicit field predicates on `list`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`.
2. **Profile Collection Scrape**: Any user attempts `list` on `/users`.
3. **UID Spoofing on Profile Create**: User A attempts `create` on `/users/userA` with `{ uid: "userB", ... }`.
4. **Shadow Field Injection on Profile**: User A creates `/users/userA` with an extra `{ isAdmin: true }` ghost field.
5. **Client-Forged Timestamp**: User A creates `/users/userA` with `createdAt: Timestamp.fromMillis(0)` instead of `serverTimestamp()`.
6. **Unverified Email Write**: Unverified auth session (`email_verified: false`) attempts `create` on `/users/userA`.
7. **ID Poisoning**: User A attempts `create` on `/users/userA/favourites/bad$id!with*chars` or a 200-character ID.
8. **Cross-User Favourite Injection**: User B attempts `create` on `/users/userA/favourites/fav1` even with `userId: "userB"`.
9. **Orphaned Favourite (No Parent Profile)**: User A attempts `create` on `/users/userA/favourites/fav1` before `/users/userA` exists.
10. **Non-Admin AdminBusUpdate Tampering**: Regular verified user attempts `create` on `/adminBusUpdates/upd_1`.
11. **Unverified Admin Email Spoofing**: Unverified user with spoofed email attempts `create` on `/adminBusUpdates/upd_1`.
12. **Blanket AdminBusUpdate Scrape Without Active Predicate**: Client attempts `list` on `/adminBusUpdates` without `where('isActive', '==', true)`.
