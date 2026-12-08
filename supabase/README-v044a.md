# LaLePro v0.4.4a — Consolidation (DEV only)

## Acceptance record, 2026-12-08
v0.4.3 passed a real two-way DEV workflow: two Safari sessions (9 + 5 ratings, revisions 1 and 2), followed by an in-chat session (3 actual ratings, revision 3). The user confirmed Safari refreshed to revision 3 and Direct Voice was audible in the chat card. Exact retry returned already_applied, and the second DEV profile stayed at revision 0. Read-only consolidation check: 3 sessions, 17 events, full relational log and JSON snapshot agree; reference engine replay of all three DEV sessions matched the archived candidate and cloud checksum. No production progress imported. No personal IDs, session IDs, tokens, snapshots or receipts from the live profiles are published here.
The original session bundle, snapshot and SHA-256 manifest were unavailable in the next execution environment; prior acceptance reconstructed a new baseline. Do not claim that original manifest was checked. This consolidation recovered the adapter itself, matched its SHA-256 against the reconstructed manifest and matched engine/bridge/fixture blobs to GitHub. The adapter is preserved byte-for-byte, not certified production-safe.

## Reproduce offline
Python 3.9+ with IANA timezone data, Node.js (no npm dependencies). From a clean checkout:
```sh
python -m unittest -v test_engine test_agent_bridge
python supabase/test_v041_fixture.py
node test_agent_voice.js
node supabase/test_v042_web.js
python -m unittest discover -s supabase -p test_v043_agent.py -v
```
The last command was run in Python 3.13 during consolidation: 10 tests PASS. It creates in-memory synthetic snapshots using v041_fixture.json and fixed dummy session IDs; does not read progress.json, does not call SQL or the network. The other commands are existing regression entry points; see earlier version reports for their results. Local SHA-256 of adapter: c1127ae666880364db3462f27e4c9f18abf2930c4d15a254e1c94e561d21f93c.
For integration tests use a fresh isolated lalepro-dev equivalent only: apply v041_database.sql, v041_seed_dev.sql, then v041_transaction_test.sql (rollback, requires empty DEV learner histories). Do not reseed or reset the existing accepted revision-3 profile. Web UI: /lalepro/dev-sync/. Existing v041 SQL and v042 web regression tests remain unchanged.

## Adapter and persistent session packets
agent_supabase.py is a DEV administrator simulation, not a user-facing authentication mechanism. prepare(snapshot, anchor, suffix, day, cap) creates a bridge bundle; request(snapshot, bundle, actual_events, confirmed_suffix) validates and returns RPC request and candidate; sql_for_commit generates a transaction with candidate MD5 check. Caller must verify project identity and explicit user selection, ensure a uniquely matched anchor, validate full source snapshot against cloud, execute whole transaction, read back audit and retry outcome. Do not trust caller-supplied profile IDs or packet hashes as authentication. Never execute arbitrary SQL in the production agent. The original acceptance transaction also checked snapshot digests and audit counts outside the generator. MD5 here is only a regression comparison; future code should use full JSON equality for atomic candidate comparison.
For recovery, persist an immutable versioned lesson envelope (project/collection, selected profile reference, exact catalog/settings versions, base revision, snapshot hash, session ID/date, plan, cap, actual events, request and receipt) to authorized private durable storage before sending. Write candidate separately. On restart reload envelope and fresh cloud receipt, verify exact retry or stop on conflict; never reconstruct invented events, overwrite newer progress, or save secrets in chat or GitHub. Original adapter does not implement durable storage or token authorization. Those are follow-up tasks.

## Next stages
- v0.4.4b: design and test scoped end-user access; see SECURE-AGENT-v044b.md.
- v0.4.4c: real airplane mode, reload/relogin, lost response, parallel-session conflict, durable draft and outbox recovery, expanded engine parity tests.
- v0.4.4d: backup / restore (private JSON with checksums and verified restore into isolated target).
- v0.4.4e: release candidate acceptance. No production migration without separate authorization and passed security/recovery gates.
Known open: Python direct REST, production access, real offline recovery, browser voice in DEV web UI, original missing manifest. Existing main web app and real progress untouched.
