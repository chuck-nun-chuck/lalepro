# E4.4 Offline & Recovery — 2026-12-09

Build 29ee98d0405042db16faff7e, public synthetic pilot. CI run [48309624312](https://github.com/chuck-nun-chuck/lalepro/actions/runs/48309624312), commit 8710c259b1d4791879667d34464e3da12be4566b: Chromium passed offline cached restart, draft/outbox recovery, real RPC with simulated response loss, idempotent retry and receipt uniqueness. WebKit passed the draft/outbox and response-loss recovery checks after online navigation fallback, but both offline reload and explicit offline navigation failed. Overall CI remains failure.

Manual evidence: on 2026-12-09 the user reported that the page successfully loaded without internet in Safari on physical iPhone, following the checklist (open pilot, wait for cache 7/7, airplane mode with Wi-Fi off, reload). This is user-reported shell navigation evidence only, not independently instrumented or an authenticated offline lesson. Device OS/browser version not independently captured. It supports but does not prove a Playwright-specific limitation.

Decision: retain strict automated offline navigation assertion; do not relabel failed CI as success. Continue non-destructive backup/export validation independently. Full E4.4 acceptance remains conditional on resolution or explicit documented acceptance of the WebKit test-environment exception. No production authorization or real data migration.
