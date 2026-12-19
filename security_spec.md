# Security Specification — PresenScan

## 1. Data Invariants
1. Every `Event` belongs to a single verified `ownerId` matching `request.auth.uid`.
2. Every `Participant` and `CardConfig` resides inside `/events/{eventId}/...` and must reference an existing parent event whose `ownerId` matches `request.auth.uid` (or verified admin `wahyu8661@guru.smp.belajar.id`).
3. `Participant` documents intentionally contain **zero PII** (no email, phone, address, or government IDs) so that public read-only display boards (`isPublicBoard == true`) never expose sensitive personal data.
4. All document IDs (`eventId`, `participantId`, `settingId`) match `^[a-zA-Z0-9_\-]+$` with length ≤ 128.
5. All timestamps (`createdAt`, `updatedAt`, and `checkedInAt` when present) strictly equal `request.time`.
6. Immutable ownership/identity fields (`ownerId`, `eventId`, `createdAt`) cannot be modified on update.
7. Archived events (`status == 'archived'`) lock participant updates unless reopened/managed by admin.
8. Strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) reject shadow/ghost fields.
9. `isVerified()` (`request.auth.token.email_verified == true`) is required for all write operations and owner-scoped list queries.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Event Creation**: Unauthenticated client creates `/events/ev1` with valid fields.
2. **Spoofed Owner ID**: Verified user `userA` creates `/events/ev2` with `ownerId: "userB"`.
3. **Unverified Admin Email Spoof**: User with `email: "wahyu8661@guru.smp.belajar.id"` and `email_verified: false` attempts to list/update another user's event.
4. **Shadow Field Injection on Create**: User creates `/events/ev3` with extra ghost field `isVerified: true`.
5. **Client-Forged Timestamp**: User creates `/events/ev4` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
6. **ID Poisoning**: User writes `/events/<150-char-invalid-chars!!>`.
7. **Orphaned Participant Write**: User creates `/events/nonexistent/participants/p1`.
8. **Cross-Tenant Participant Tamper**: Verified user `userB` attempts to mark `present` on `userA`'s event participant.
9. **Value Poisoning on Update**: Owner updates participant `status` to `"hacked"` or `note` to a 5,000-char string.
10. **Immutable Field Mutation**: Owner updates participant `ownerId` or `eventId` or `createdAt`.
11. **Private Board Scraping**: Unauthenticated viewer attempts to `list` participants on an event where `isPublicBoard == false`.
12. **Blanket Event Listing**: Non-admin user attempts to `list` `/events` without filtering `ownerId == request.auth.uid`.
