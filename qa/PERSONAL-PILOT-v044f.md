# v0.4.4f — Personal Pilot infrastructure boundary

Baseline: a57f649a23859d2286a1cd99f6e9501fbd6a8e37; e.4.6.7 run 48328506158, 5/6 jobs passed. WebKit emulated offline navigation still fails; independent authenticated transport-cut and all four browser backup roundtrips passed. No waiver.

## Provisioned infrastructure (2026-12-09)
- DEV: mbciqpgsyxgamdxxlwtw, unchanged.
- PERSONAL: dlnvoxuvsrhbpygixhsa, lalepro-personal, eu-west-1, ACTIVE_HEALTHY, quoted incremental monthly cost $0.
- Verified zero public tables, zero Auth users, zero migrations immediately after creation.
- No copying of DEV rows, credentials, JWT keys, grants, real progress or user identities.
- No production deployment. Browser-only scope; Account Linking and delegated writes excluded.

## Required before admission
1. Freeze exact candidate/source and verify deployed bytes. Separate dedicated HTTPS origin, never another path on existing Pages origin.
2. Versioned minimal schema and migrations reviewed against actual DEV behavior; exclude connectivity probes, reader, delegated grants, admin simulation and diagnostic routes. Only synthetic catalog initially; no live profile bootstrap.
3. Default deny, explicit RLS and grants; actual anon/nonmember/A-B HTTP isolation, session expiry/revocation, immutable history and receipt parity. Disable public signup, anonymous sign-in and unused providers; strong password policy and assess leaked-password protection availability on Free. No service-role key in client or repository.
4. Dedicated synthetic accounts only for acceptance; operator provisions personal account after security review. No automatic import. Separate key custody, encrypted backup, restore rehearsal; private files never in Pages or Git.
5. Physical iPhone acceptance and signed scope decision. Keep WebKit emulation failure visible; no automatic waiver.
6. Explicit separate user approval before any real progress read/transfer.
Decision: infrastructure created; personal data admission NO-GO. Existing master and DEV untouched.

## F3.1 completed
Synthetic Auth/RLS/HTTP acceptance PASS on 0e9fe23866e18ac7953e751df34383396de43043, run 48378936575. All QA sessions and non-revoked refresh tokens independently verified zero. See ACCEPTANCE-f3.1.md for scope, 3600s JWT decision, remaining WARN and limitations. No real data admission. Next: separate origin and release build, content review.

## F3.2 completed within synthetic scope
Separate Pages origin https://lalepro-personal.pages.dev/ accepted; source 0424d4a4cded07c844a17c26356395c0ebb0f260, build 574757523a193e22ad74c4d0. CI 48394511282 deployment integrity and authenticated WebKit transport cut PASS; previous 48387848832 Chromium PASS and WebKit offline emulation FAIL preserved. Independent SQL 0 active auth sessions / 0 non-revoked refresh tokens / 0 OAuth clients; 5 synthetic receipts/events. F3.2 CLOSED / PASS for synthetic infrastructure and actual transport acceptance; residual emulation issue and physical iPhone f.6 mandatory, no real data or release waiver. Next f.4 Content Acceptance and f.5 personal encrypted backup. See qa/ACCEPTANCE-f3.2.md.

## F4 content candidate v2
550 new cards editorially reviewed, 37 corrected with preserved IDs and content_version=2; 513 unchanged. Original 50 cafe cards unchanged. Candidate only, 600 total (460 A1/140 A2); offline exact current Python/JS test PASS locally, 75 scenarios, 126 synthetic sessions, 5780 events and 296 negative checks per engine. 11 exact source-reconstructable modules, merged candidate and manifest under content/accepted/f4-v2; dedicated CI verifies committed bytes and public fixture overlaps. No working data/DB/auth/deployment changes. f.4 repository CI pending; real catalog import requires separate versioned migration and explicit authorization after remaining release gates.

## F4 completed — CLOSED / PASS
CI run 48403592631 / job 148659677652 on 4dff18a passed all checks, including the 12 public synthetic fixture entries. Verified 600-card v2 candidate and both current engines; 37 edits, 550 preserved new IDs, no change to 50 working cards. Closure: content/accepted/f4-v2/CLOSURE.md. Scope: educational/offline acceptance only, no real data, DB, app, or DEV/master modification. Next f.5 Personal Backup & Recovery. Real catalog admission remains separate and versioned, after release/security/physical iPhone gates and explicit authorization.

## F5 Personal Backup & Recovery — CLOSED / PASS (synthetic scope)
CI 48405111706 offline (148665108392) and browser rehearsal (148665264697) SUCCESS, source e2a860b38992e046886c6e68bfa66f41963436be. AES-256-GCM Personal envelope, profile/project/origin binding, receipt/event reconstruction, historical version and cap rehearsal, local state/lost response classification, exclusive private restore. Actual QA-B idle/draft/pending capture and encrypted isolated roundtrip PASS. No learning RPC; post-run counts unchanged 5 receipts/events, 0 auth sessions/active refresh tokens. See qa/ACCEPTANCE-f5.md. End-user/owner export and independent key custody/recovery copy acceptance still needed before real data. No live restore or real data admission. Next f.6 physical iPhone Safari acceptance, while f.7 remains blocked by remaining security, content admission and operational release gates.

## F6 physical iPhone acceptance prepared — OPEN
Read-only personal SQL preflight: A rev3, B rev2, C no profile, zero auth sessions/unrevoked refresh tokens, B six available first-pass pairs. Protocol qa/ACCEPTANCE-f6.md pins accepted Pages build and one synthetic B lesson/one hard rating, two physical airplane-mode Safari reloads, online recovery and sync, logout and separate global cleanup/postflight SQL. No device evidence yet; no real release or data migration.

## F6 iPhone Acceptance — CLOSED / PASS (synthetic scope)
Operator reports all 33 physical Safari checks PASS for build 574757523a193e22ad74c4d0, including two airplane-mode reloads. Independent SQL and HTTP exact receipt 52bc87ab-3f9c-48eb-bbff-fbde39d86e7d, QA-B rev2→3, one DEV-003 hard pass1 es-ru. CI 48408886764 / 148678693570 SUCCESS: global B logout, revoked bearer/refresh denial. Postflight 0 sessions, 0 unrevoked refresh tokens, 6 synthetic receipts/events, A unchanged. Prior emulation FAIL retained, physical device report and server evidence separately documented. Minor plural grammar issue tracked for next build. See qa/ACCEPTANCE-f6.md. f.7 remains gated on owner export/key custody, security risk disposition including abandoned sessions, versioned real content admission and explicit approval. No live migration or deployment changes.

## F7 RC1 — CI PASS / release OPEN
Source fd332d2af24948d3f39153f958b077010c4e16a4, build 798551c4974ba414be46540e, CI 48410284997 all three jobs SUCCESS. User-facing browser encrypted export, separate raw random key and offline interoperable restore, scope=others/global login/logout policy and Russian plural fix. Exact RC ZIP and separate offline versioned catalog v1/v2 registry verified independently. Actual personal QA-B auth tests and postflight SQL 0 active sessions/tokens, unchanged 6 synthetic receipts/events. See qa/ACCEPTANCE-f7.md. GO only to synthetic RC deployment/physical owner-key acceptance; current app is still synthetic-only, no guarded real catalog enrollment/migration yet. No real progress or real owner admitted, no actual deployment. Retain prior accepted build for rollback. f.7 OPEN pending exact new deployment, physical iPhone key/download/restore proof, real catalog/settings support, residual security decision and explicit authorization.

## F7.1 closed / F7.2 live acceptance PASS
RC1 build 798551c4974ba414be46540e deployed to existing personal Pages production. Retry run 48413581966 integrity job 148702034589 and export job 148702180368 SUCCESS: exact 10 canonical files/headers, live QA-B idle/draft/pending encrypted downloads, restore using secondary key after primary removed, actual global logout and old token denial. Pending write deliberately blocked; postflight SQL unchanged 6 synthetic receipts/events, 0 sessions/refresh tokens/OAuth clients, A/B rev3. GO for physical synthetic f7.2 only; independent owner key custody and offline restore remain OPEN. See qa/ACCEPTANCE-f7.1-f7.2.md. No real-data transfer or admission.
