# LaLePro v0.4.1 Database — DEV
Status: applied to isolated lalepro-dev on 2026-12-08; no production progress imported.
Migration: 20261208163732 / lalepro_v041_database.
Reference engine blob: 101088b92c64cc74e4b5f50642c686ed33f13bdd.

## Model
- lp_collections: immutable versioned schema-1 cards.json, including topic metadata, card language, examples and content versions.
- lp_learning: owner + collection, catalog version, schema-1 settings.json, progress.json and monotonic revision. Current progress snapshot is the canonical engine export.
- lp_sessions: immutable commit receipts (session, version metadata, temporary cap, revision and summary).
- lp_review_events: immutable typed events with ordinal, card, direction, rating and date. The snapshot and relational audit are written in one transaction. Duplicate storage intentionally preserves exact engine JSON and queryable history.
- All exposed tables have RLS; authenticated clients can read catalogs and only their own progress/receipts/events. No direct insert/update/delete grants. Anonymous clients cannot read or execute the commit RPC.
- lp_commit_session is a SECURITY INVOKER wrapper; the explicitly scoped SECURITY DEFINER implementation is in non-exposed lalepro_private, empty search_path, no dynamic SQL, derives owner from auth.uid(), requires a confirmed non-anonymous account. The private schema must remain excluded from exposed API schemas. The developer plugin is privileged and bypasses RLS; do not treat it as an end-user identity.

## Client contract
Read lp_learning and matching version of lp_collections (authenticated). The documents can be passed directly to engine.py. Submit actual events, not proposed state:
```json
{"p_collection":"DEV-041","p_catalog_version":1,"p_settings_revision":0,"p_session":{"session_id":"example-new-id","date":"2026-12-08","base_revision":0,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"}]},"p_cap":5}
```
p_cap is null or integer 5..100 (Agent Bridge override). The server locks the learner row FOR UPDATE, checks exact retry before revision, then catalog/settings revision, validates plan membership and ratings, computes the state with schema-1 algorithm, commits the snapshot, receipt and all events atomically. Returns status applied/already_applied and current progress; an old exact retry returns the latest snapshot. Same session ID with any different request metadata or events returns SESSION_ID_CONFLICT. STALE_REVISION / SNAPSHOT_CONFLICT require manual reconciliation; retain unsent session in client queue. No silent overwrite. Invalid payloads abort the transaction. This is intentionally stricter than engine.py on request shape, session ID length/no colon, and metadata on retries.
Catalog and settings are currently provisioned administratively, not editable by clients. Version existing content by adding a new catalog version rather than overwriting old data. Only schema-1 Spanish/Russian directions are supported. Date is a client-supplied ISO calendar day (for offline); production date policy and settings/version transitions are not implemented. Full JSON history grows with use; measure before scaling. No automatic conflict merge.

## Reproduce
1. Apply v041_database.sql only to an isolated Supabase project (after confirming no existing names).
2. v041_seed_dev.sql requires exactly two confirmed non-anonymous test users; it creates DEV-041 and two empty learner snapshots, without overwriting existing rows.
3. python supabase/test_v041_fixture.py runs reference engine on synthetic fixture only.
4. Execute v041_transaction_test.sql with privileged SQL access. It switches to authenticated/anon roles and simulates JWT subjects for the two DEV users, asserts expected outputs, tests exact retries, conflicting retry, stale and version conflicts, invalid event rollback, direct-write denials, owner separation and anonymous denials. Entire test transaction rolls back. The two MD5 values compare PostgreSQL JSONB serialization with Python outputs; they are regression checks, not security signatures.

## Verified / open
Applied migration and verified 4 new RLS tables; 12 synthetic cards, 2 profiles revision 0; 3 sessions / 25 events inside rollback test, 0 persisted sessions/events afterward. Both Python regression digests matched on live SQL. Previous Connectivity probe rows remain untouched. Security Advisor reported existing leaked password protection warning only.
Still open: real HTTP RPC test, simultaneous independent transactions under concurrency, broader scheduler parity (adaptive/mixed/reverse/temporary caps), direct Python REST (container DNS limitation), client outbox and conflict UX, auth-scoped agent write path, settings/catalog transitions, backups and production migration. Never migrate real progress in v0.4.1.
