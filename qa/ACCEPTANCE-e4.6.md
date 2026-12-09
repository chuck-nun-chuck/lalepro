# E4.6 Final Integration & Acceptance — 2026-12-09
Base: 69a8e56b6f4a37b73500415f17baac390276feb4 (E4.5.1). Synthetic DEV-041 only.
E4.5 CI run 48314736982: success. E4.4 run 48309624312: Chromium pass, WebKit offline navigation fail; user-reported physical Safari shell reload pass only.

## Gates
- Combined E4.6 CI: engine, bridge, historical contract, legacy backup, encrypted Backup v2, disaster rehearsal, agent tests and strict Chromium/WebKit smoke. Pending new run. Browser smoke targets existing deployed build 29ee98d0405042db16faff7e, not the integration branch's web assets; cannot establish candidate deployment parity.
- Authenticated source-v2 browser export: pending. Capture locally, never upload plaintext or keys to GitHub. Verify trusted profile independently, encrypt, restore to new private directory, compare exact source, settings history, receipts, draft/pending/last/archive; verify tamper and wrong key/profile rejection. No live restore or automatic outbox submission.
- Security: prior synthetic pilot SQL checks passed; shared Pages origin is not isolation. Production origin/project separation, key custody, and installed candidate audit remain pending.
- Physical iPhone: authenticated draft, airplane-mode restart, reauthentication, queue recovery and receipt parity pending. Do not waive strict WebKit failure implicitly.
- Account Linking remains NO-GO. No real data migration or master merge.
- Before a GO: record exact candidate SHA, deployed manifest/build, CI run IDs, browser evidence and recovery evidence; review open gates and explicit operator approval. On any failure retain branch and evidence, no destructive rollback or profile reset.

Decision: NO-GO for production; synthetic integration candidate only. CI consumes dedicated QA revision budget; stop rather than reset or use another profile.

## E4.6.3 — isolated live sync fixture
E4.6.2 run 48321449621: deterministic fixtures 2/2 and offline-backup PASS; smoke failed QA_FIXTURE_EXHAUSTED. On lalepro-dev the existing confirmed nonanonymous qa-sync account had no learning/history/membership. Operator inserted only its empty DEV-041 profile at catalog v1, settings v0, and stage membership using existing admission/history triggers. Verified revision 0, zero receipts, one settings-history row; qa-primary revision 24, 24 receipts and progress digest unchanged. qa-secondary and qa-restore remain uninitialized. No auth, RLS or RPC changes. Workflow uses dedicated QA_SYNC_PASSWORD (secret availability not independently verified); no primary-password fallback. Read-only planner preflight reserves the four required one-rating sessions before starting Chromium, two before WebKit. Exhaustion remains a hard gate, not a pass. Existing strict offline navigation checks preserved. This is a finite live fixture, not automatic per-run provisioning. Never reset history; provision an independently approved synthetic fixture when necessary. New CI pending.

## E4.6.4 — credential gate
E4.6.3 run 48323193307: deterministic-fixtures and offline-backup PASS; smoke failed before browser launch because QA_PASSWORD was empty. Operator must configure QA_SYNC_PASSWORD in GitHub Actions environment lalepro-qa for qa-sync@lalepro.example. No credential fallback or plaintext storage. Added fail-fast validation before browser dependency installation. Actual Auth, RPC, WebKit and browser backup gates remain unverified. No database changes in this step.
