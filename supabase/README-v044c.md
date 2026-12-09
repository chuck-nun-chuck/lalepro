# LaLePro v0.4.4c Offline & Recovery — acceptance candidate

## Status (2026-12-09)
Identity Probe v0.4.4b3.1 archived on master (87ce78d415815544925b9eafa822b3f7c8cd7d41). Account Linking remains NO-GO. Existing recovery branch v044c-offline-recovery at 101b86c8119ae869ae490e4cc31679487a3fa658 was discovered already containing five commits. It is not overwritten; this acceptance branch is based on that exact head. No merge to master or Pages deployment in this step. No changes to Supabase, Sites, Library or real progress. Tests use synthetic DEV-041 only; no actual Supabase requests.

## Existing candidate changes reviewed
- recovery.js: replay the persisted draft from its frozen snapshot, compare exact queue and ratings, reconstruct and compare immutable pending request/candidate; reject invalid owner, inconsistent or damaged local state. Preserve v042 IndexedDB database and record format.
- Web Locks exclusive per profile; refuse if lock unavailable or already occupied. Reload durable record before action; if newer, refresh UI and cancel original action (do not automatically replay a rating against another card). CAS remains in IndexedDB. Old v042 tabs do not use Web Locks; close them before switching versions.
- Confirm receipt at its expected revision position in both RPC progress and fresh snapshot. A newer snapshot can be accepted only if it preserves the expected receipt. Reject regressing snapshots or same-revision divergent progress.
- DEV-only checkbox intentionally discards next successful HTTP acknowledgement before local persistence; exact request stays in outbox for retry. This is a fault injection, not a network interruption.
- Service worker cache version bump includes recovery.js; only app assets cached, not API. Actual cache upgrade/activation and Safari behavior pending.

## Executed independent tests
1. Sanitized Identity Probe: original archive checksum and 15 manifest entries matched; sanitized 13-file manifest verified and 15/15 Node tests passed. Published 14 files including manifest, verified exact Git blobs.
2. v042 baseline: Node 22.16.0, exact app/core/engine source, two complex mock tests passed (draft/reload/outbox/lost reply/failed refresh/auth/profile separation; stale tab and server conflict/explicit archive). This baseline run was local only.
3. Candidate helper regression: retrieved exact engine.js, core.js, recovery.js and v041_fixture.json from the candidate commit. Executed the existing test's 16 assertions independently in JS runtime: 16/16 PASS. app.js and sw.js parsed.
4. Candidate application regression: Node 22.16.0, 3/3 tests in test_v044c_app_mock.js. Uses actual candidate app.js and recovery.js matched to Git blobs ad7499720945862594ec338153f7ee420980ddc8 and ed2470a8310a342de9d65bc97c9ca5ac8f6bd541. Existing engine/core unchanged. Test simulates DOM, asynchronous IndexedDB, Web Locks and the API; no actual browser/network/database. The server double uses the JS engine for synthetic progress, so this is not independent Python/SQL parity.
   - Saved draft and pending survive recreation of app context; authentication is not persisted; commit response lost after simulated commit, subsequent refresh failure and 401 retain same pending; exact byte-for-byte four POST attempts, one simulated commit; separate B profile; no test password/token in stored records.
   - Stale tab action canceled, simulated other-device revision produces persistent conflict, explicit archive preserves exact pending and no auto-rebase.
   - DEV acknowledgement-drop checkbox: one simulated commit, two identical POSTs, already_applied, verified final candidate.
5. Attempted Chromium 144.0.7559.96 via Playwright 1.57.0: browser launched but local loopback navigation was blocked by environment policy ERR_BLOCKED_BY_ADMINISTRATOR before app loaded. No real IndexedDB/SW/Web Locks/browser or HTTP acceptance claimed; no workaround attempted. Browser harness is not part of the accepted automated suite.

## Reproduce from candidate checkout
Node 22+:
    node supabase/test_v042_web.js
    node supabase/test_v044c_recovery.js
    node --test supabase/test_v044c_app_mock.js
SHA-256 of added mock test:
03daa8f03d1d8e7d0ad37b4171782887b21e06e09f414fefd2577c2c2793a5c7
The first listed suite is the pre-existing v042 regression; it was not rerun as a separate suite in this step.

## Gate before deploying/updating existing DEV Pages
Review/approve merge of acceptance branch only after inspecting diff. Do not reset existing DEV profiles or change production. Close all old tabs. Before update, online sign-in using DEV account and export any unfinished queue/draft (the old DB is deliberately preserved, synthetic local data unencrypted). Ensure service worker serves v0.4.4c and supports Web Locks; if unavailable, stop, do not bypass locking. Keep existing single unresolved session policy; no offline first login or offline access to cached personal data after reload. Offline study is supported while authenticated page stays open; online re-authentication required on reload/expiry.

## Physical device and live DEV acceptance (pending)
Use only existing synthetic test accounts, no production login. Record initial revision and event counts without owner IDs. No password, JWT, raw local storage or real learning progress in report. Tests intentionally create DEV sessions; do not reset accepted history.
1. Verify installed shell/controller after online load and same-origin assets.
2. Airplane mode with Wi-Fi and mobile disabled while page open; start, rate at least one card, close/reopen or reload shell offline. Expect locked login, no cloud writes. Restore network, re-login, exact draft/ratings restored.
3. Finish offline; reload; re-login online; exact pending persists then server applies once. Compare actual receipt, revision +1 and event count.
4. DEV test checkbox: select before sync of a new synthetic session. Server may accept while UI intentionally discards response; outbox remains. Re-login or press sync, get already_applied; no duplicate revision/event.
5. Two tabs with same account at same draft. Rate in tab A, attempt stale rating in B; B must cancel action and refresh, not score another card. Confirm Web Locks/CAS behavior.
6. Simulate independent device/context committing at same base revision while first context is offline. Reconnect first; STALE_REVISION must stop and preserve pending; export before explicit archive. Confirm no automatic merge. This needs genuinely independent browser storage, not two same-origin tabs.
7. Test separate DEV B and first-party RLS/RPC after v044b3 migration using actual browser auth; A's history stays isolated. Recheck exact retry and conflicting ID rejection.
8. Verify actual Safari/iOS offline shell, IndexedDB persistence under reload/close, SW update and token absence from local app storage. OS eviction/private browsing/purge is not guaranteed; backup/restore is separate v044d.

NO-GO for production migration until device and real DEV acceptance, backup/restore, and release gates are complete. No direct OAuth or actual learner data enabled.
