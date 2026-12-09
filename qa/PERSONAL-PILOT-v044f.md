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
