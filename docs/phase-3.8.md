# Phase 3.8 — staged Firebase integration

Target: `posts-pro` only. No deployment, Firebase rules publication or Cloudinary change was performed by this integration. The rules file is a copy of the user's reported published file, not an independently retrieved live ruleset.

## Implemented

- New Firebase web configuration, verified-email UI administrator check.
- Default-deny rules snapshot, profile bootstrap fails closed, existing profile writes preserve server-controlled privileges, separate public profile directory.
- Guests read publicPostContent; verified ordinary users read publicPostContent and userPostContent/{uid}; verified administrator reads sermonPosts. Remove legacy unauthenticated REST fallback. Restrict several full-tree aggregate listeners to admins.
- Preserve legacy UI and source. Cloud access remains disabled (`USE_FIREBASE = false`, CSP `connect-src 'none'`).

## Remaining compatibility blockers

| Operation | Required change |
|---|---|
| Feed creation/edit/moderation/deletion | Trusted backend materializes public and per-user records with allowlisted fields; atomically revoke outdated visibility and exclude pending/deleted/private records from public output. |
| Followers/following | Replace remaining aggregate reads with authorized edge reads and trusted projections; preserve follow counts and audience semantics. |
| Likes/seen/shares | Read permitted per-user/per-post records and derive trusted counters instead of client global transactions. |
| Notifications | Trusted writer generates and removes cross-user notifications; recipients may only modify their own read state or delete under current rules. |
| Selected audience | Align audienceUidMap creation and validation with published rules; verify audience changes and revocation. |
| Private media | Independent storage with server-authorized access; public media URLs do not become private just because database rules restrict their records. |
| Admin moderation and account deletion | Verify atomic multi-path cleanup, projection removal, and server-enforced role checks. |
| Local cache, asset and SDK integration | Verify browser behavior and auth domains; audit cache removal on logout; replace missing assets; keep current SDK until separately verified. |

Do not relax privacy rules just to restore old client behavior. A trusted server writer is not yet implemented. Cloudinary and Storage remain unconfigured. Do not enable the cloud gate until emulator authorization cases, two-account browser tests, media isolation and the deployed rules equivalence are verified. No website or backend deployment without explicit approval.

## Tests

Run `node tests/phase-3.8.mjs` from the repository. Static and mocked checks cover project identity, cloud gate, default deny, script syntax, guest/viewer/admin routing, blocked/unverified users, merged projections and stale listener handling. These checks do not exercise actual Firebase rules or authenticate real users.
