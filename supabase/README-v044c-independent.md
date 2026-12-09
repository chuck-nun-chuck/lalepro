# Independent v0.4.4c recovery validation (2026-12-09)

Identity Probe was archived in master at 87ce78d415815544925b9eafa822b3f7c8cd7d41; original ZIP and all 15 original checksums matched; sanitized 13-file manifest and 15/15 Node tests passed. Account Linking remains NO-GO. The v044c-offline-recovery branch already existed at 101b86c8119ae869ae490e4cc31679487a3fa658 when independently inspected. While testing, master advanced to 16eec3888b80b66f08f30ecb70fba867b0473185 with the candidate and README-v044c.md. Preserve that work. This supplement adds only the independently tested mock application suite; the checked app/recovery blobs remain unchanged. No external API requests or changes to lalepro-dev, Sites, Library or actual progress were made by the independent checks.

## Executed tests

- v042 baseline: actual app/core/engine source, Node 22.16.0; two local complex tests passed with simulated storage/API.
- Existing candidate helper suite: retrieved actual candidate engine/core/recovery and v041 fixture; executed 16 assertions in JS runtime, 16/16 PASS. app.js and sw.js parsed.
- Candidate application regression: Node 22.16.0, 3/3 tests in test_v044c_app_mock.js. Actual app/recovery source matched Git blobs ad7499720945862594ec338153f7ee420980ddc8 and ed2470a8310a342de9d65bc97c9ca5ac8f6bd541. The suite uses a simulated DOM, asynchronous IndexedDB, Web Locks and Data API, NOT a real browser, network or PostgreSQL. The server double uses the JS engine for synthetic progress, so this is not independent Python/SQL parity.
  - Draft/outbox survives recreation of app context; auth is not persisted; commit response lost after simulated commit, refresh failure and 401 retain same pending; four byte-identical POST attempts, exactly one simulated commit. Separate B profile; no test password/token in stored records.
  - Stale tab action canceled, simulated other-device revision produces persistent conflict, explicit archive preserves exact pending and no auto-rebase.
  - Intentional HTTP acknowledgement-drop checkbox: one simulated commit, two identical POSTs, already_applied, exact final candidate.
- Chromium 144.0.7559.96 via Playwright 1.57.0 launched, but loopback navigation was blocked by environment policy ERR_BLOCKED_BY_ADMINISTRATOR before app loaded. No real IndexedDB/SW/Web Locks/browser or HTTP acceptance claimed; no workaround attempted.

## Reproduce
Node 22+:
    node supabase/test_v042_web.js
    node supabase/test_v044c_recovery.js
    node --test supabase/test_v044c_app_mock.js
SHA-256 of added mock test:
03daa8f03d1d8e7d0ad37b4171782887b21e06e09f414fefd2577c2c2793a5c7
The pre-existing v042 regression is listed for full reproduction; it was not rerun as a separate suite in this independent step.

## Remaining gate
Follow README-v044c.md for actual Safari/DEV acceptance. The independent checks did not verify GitHub Pages deployment or live device behavior. Verify v0.4.4c header and service-worker activation before any test, close v042 tabs, export existing synthetic queue/draft, never clear storage. No offline first login or offline access after reload. Web Locks required; if unavailable, stop. Test physical airplane mode, draft/outbox reload, intentional acknowledgement drop with actual DEV RPC, same-origin stale tab and independent device conflict, separate DEV B and first-party RLS/RPC after v044b3. Record only synthetic session IDs/counts and redacted report. Do not reset accepted DEV history. NO-GO for production migration before device/real DEV acceptance and backup/restore. Account Linking remains paused.
