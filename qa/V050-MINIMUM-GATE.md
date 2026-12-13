# v0.5 Personal Learning — P0 entry checkpoint (2026-12-09)

Decision: [Issue #1](https://github.com/chuck-nun-chuck/lalepro/issues/1). Frozen foundation `v044f-personal-pilot` at 0ccb94db0fce45823cc5e35021b416839133496f. No merge/deployment or production hardening. New work on `v050-personal-learning`.

## Minimum gate evidence review (historical, not a new live run)
- Auth, RLS/access isolation, duplicate commit and stale revision: f3.1 run 48378936575 SUCCESS (actual synthetic A/B/C HTTP), recorded in ACCEPTANCE-f3.1.md. RC1 session policy run 48410284997 SUCCESS, live integrity/export run 48413581966 SUCCESS.
- End-to-end test profile session and reload: f6 operator reports 33/33; independent receipt and server cleanup run 48408886764 SUCCESS. QA-B rev2→3, one DEV-003 hard rating, ID 52bc87ab-3f9c-48eb-bbff-fbde39d86e7d. This evidence is for prior f32 build; no new v0.5 device test implied.
- Backup: f5 and f7.1 encrypted synthetic isolated restore succeeded, including actual browser capture. New simple local JSON pack/verify/restore is separate and offline, fixed trusted catalog/settings only, with no live overwrite. Its new CI passed; see the checkpoint below.
- Historical Security Advisor no ERROR; password-breach protection unavailable on Free, residual abandoned offline session risk mitigated by RC1 scope=others at next online login. No new security audit performed. Require explicit risk disposition and verify current candidate before real learning. No verified current v0.5 deployment or live catalog admission.
- f7.2 physical 12/16 PARTIAL PASS; secondary key retrieval/restore and logout checks remain unperformed/deferred, not PASS. Account Linking remains NO-GO.

## Local JSON workflow
`learning_backup.py` is an offline convenience tool for the existing reference engine's fixed catalog/settings contract, not an encrypted/authenticated or version-history server backup. The checksum detects accidental corruption, not malicious tampering. It stores progress only and binds to independently supplied catalog/settings hashes. It does not reconstruct historical setting revisions/caps, capture IndexedDB drafts/outbox, or import into Supabase. Use trusted private files; never commit/upload backup or real progress. Keep existing advanced backup capabilities unchanged.

Example with synthetic progress and a private empty working directory:
```sh
python learning_backup.py pack --cards cards.json --settings settings.json --input progress.example.json --output /private/path/backup.json
python learning_backup.py verify --cards cards.json --settings settings.json --input /private/path/backup.json
python learning_backup.py restore --cards cards.json --settings settings.json --input /private/path/backup.json --output /private/path/restored.json
python -m unittest -v test_learning_backup
```
Only new output paths, no overwrite. Use a protected directory; unencrypted JSON is sensitive.

## P0 next
1. Offline tests passed. Establish candidate-specific minimum gate, including straightforward backup UX and real learning session on synthetic test profile, before explicit GO.
2. Use accepted v2 catalog (600 cards, 460 A1/140 A2, 12 topics); preserve IDs and original 50; implement guarded admission and versioned settings with no real migration.
3. Daily learning flow, es-ES audio, intensity and factual progress statistics. Prioritize user-visible learning over infrastructure work.

Status: real data admission NO-GO; no Supabase, deployed artifact, frozen branch or master changes.

## v0.5.0 offline checkpoint — PASS
CI 48421039921 / job 148722043238, source 23aedc94db16f9a6951ba02fca2ab590d98d12ab: 15 unittest cases PASS (5 new local backup, 10 bridge), engine regression PASS, exact v1/v2 catalog rehearsal PASS (50/600 cards, historical replay/retry, default plan parity, A1/A2 filtering). Logs confirm pack/verify/restore and expected rejection of overwrite/duplicate keys. No live writes. This is not a full minimum gate or authorization for real data. Next P0: usable learning catalog and daily learning flow in a synthetic candidate; retain existing protections.
