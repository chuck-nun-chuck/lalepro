# LaLePro v0.4.4d — Backup & Restore (DEV-only)

## Status and scope

Browser acceptance v0.4.4c.1 is recorded in ACCEPTANCE-v044c1.md, master commit a649cc9cbd62b25379006e3641e34849da0b54ff. GO for isolated DEV backup; no production migration and no Account Linking. The browser test's offline worker status timeout and actual local conflict archive remain noted. No live database, Sites, Browser IndexedDB, main learning progress or Library mutation is implemented or authorized here.

This release provides a separate Python 3.9+ standard-library CLI, not a browser import button or a database restore RPC. It accepts the existing DEV Web Sync "Экспорт DEV JSON" schema 1 with exact fields: schema_version, collection, settings, progress, draft, pending, last, archive. Catalog version 1/settings revision 0 are pinned to the synthetic v041_fixture.json by SHA-256, including its initial progress. No real-language collection or arbitrary revised fixture is accepted. Use only a trusted local machine, a trusted repository checkout, and synthetic DEV exports. Do not copy a real progress.json or credentials into the tool.

## Backup format 1

Top-level object: body, sha256. Body includes format=lalepro-dev-backup, version=1, environment=lalepro-dev, collection_id=DEV-041, catalog_version=1, settings_revision=0, random UUID4 backup_id, UTC created_at, and complete payload. Digest = SHA-256 of UTF-8 Python canonical JSON of body (sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False). The hash covers metadata and payload; surrounding file formatting is not included. It is an integrity checksum, not a signature, MAC, encryption, or proof of provenance. A malicious party who can change and rehash a logically valid history is not authenticated by this scheme.

Checks: exact field sets, supported versions/environment, duplicate JSON keys/non-finite values rejected, fixed catalog/settings and empty base digests, session IDs/dates/event types, full replay through unchanged engine.py, exact committed progress and log comparison, replay draft queue, immutable pending request/candidate, confirmed last receipt and archived conflict candidates. Known diagnostic strings/codes are accepted; unknown upstream diagnostic text is rejected rather than potentially bundling secrets. Keep the original export separately in that case. No passwords, access tokens, owner IDs, network clients, service_role or admin keys are required. Session IDs are data, not credentials. The legacy export has no trusted owner identity: this backup cannot establish ownership, and must never be treated as permission to import to an authenticated profile. Do not run Python with -O. DEV limits: 8 MiB input/output, 512 committed sessions, 64 archived packets.

## Commands

From the repository root, in a trusted working directory with a new output name:

    python supabase/backup_v044d.py pack /path/to/lalepro-dev-sync-export.json /path/to/dev-copy.lpbackup.json
    python supabase/backup_v044d.py verify /path/to/dev-copy.lpbackup.json
    python supabase/backup_v044d.py compare /path/to/dev-copy.lpbackup.json /path/to/current-dev-export.json
    python supabase/backup_v044d.py restore /path/to/dev-copy.lpbackup.json /path/to/new-isolated-directory

The parent directory must already exist and the restore directory must not exist. Use distinct filenames and directories outside the working data directory. pack and restore use exclusive file creation, fsync and readback. restore first validates the complete envelope, then creates a new directory containing restored-backup.json and restored-export.json; it never creates or replaces progress.json, opens IndexedDB, or connects to Supabase. An existing output file/directory, including an output symlink, is refused. No force flag, auto-merge, auto-rebase, send or apply mode. An I/O failure can leave an incomplete new directory/file; keep the original and retry with a different unused name after resolving the error. Outputs are plaintext synthetic data, not encrypted. Do not put these in shared/untrusted locations. Keep independent copies outside the browser cache.

compare reports same, older, newer or divergent based on validated committed session history and progress. It does NOT compare owner identity or local draft/outbox/archive equality. No comparison result grants permission to replace data. All restoration is isolated even for newer backups.

## Executed tests

Python 3.13.5, 9/9 unittest cases passed; pinned local fixture fields reconstructed from the synthetic catalog/settings/initial progress and checked against the actual DEV PostgreSQL jsonb::text digests. The engine.py Git blob matched master: 101088b92c64cc74e4b5f50642c686ed33f13bdd. Code/tests verified by exact Git blob before publication. Test cases include round trip with pending/last/archive, incomplete draft and altered queue, digest and metadata tamper, rehashed invalid progress, wrong catalog/settings/extra credentials, altered candidate in each packet kind, stale base and revision relationship, existing file/directory/symlink refusal, invalid restore with no directory created, duplicate keys and NaN. No real progress or real user account imported.

    python -m unittest discover -s supabase -p test_v044d_backup.py -v
    sha256sum -c supabase/v044d-source.sha256

### Independent actual DEV readback and isolated restore (2026-12-09)

Read-only SQL on lalepro-dev confirmed DEV-041 revisions 7 and 0, unchanged settings/catalog hashes, no change from prior browser acceptance. Read seven synthetic session summaries and 34 rating events only, with no owner IDs. Reconstructed revision 7 from the pinned initial snapshot via the actual engine; PostgreSQL jsonb::text MD5 matched revision 5 (f77e77d0615ef097c8c588ea321b6e6d) and revision 7 (978c44f4fe037e2cb70145a034d8dc24). The MD5 identifies existing SQL snapshots, not the backup integrity scheme. Built the schema-1 server-only export, packed format 1, verified and restored via the CLI into a fresh isolated directory; readback preserved revision 7, 7 sessions, 34 ratings and exact export content. The actual generated envelope body SHA-256 was c04992a1b77f1bdabda47a1fc431b83e457d62acff4e9d57c951b76a92874039; full JSON file SHA-256 was b828cbb6d8b780605321b0a03ffa5211a7973e60a2b0649104508dca19442e88. Actual backup is kept outside GitHub; no individual database snapshot is committed.

This is a server-history-only backup: draft, pending, last are null, archive empty because browser-only state was not accessed. Synthetic tests separately exercise those fields. Actual Safari export containing the rejected pending session (3351bf46-353b-47db-961c-fa9a5214f48e) is still needed for browser-data acceptance. Do not treat the server copy as a substitute for that export.

## Remaining acceptance

1. In the ordinary DEV Safari tab export the current JSON without clearing or changing local storage; retain the original. If the rejected pending packet is still there, export before explicit archive. Confirm its events and conflict status in the backup, not via a forced RPC.
2. Run pack, verify, compare with a current DEV export, restore into a fresh directory, and check exact readback, including pending and archive. Preserve the active browser/DB state unchanged.
3. No in-place cloud/browser restore. A future production recovery procedure needs authenticated ownership, explicit backup/restore authorization, concurrency control, data migration and isolated acceptance. A separate backup encryption/key-management design is required before real learning data. Free-tier DB disaster-recovery backup is not established by this application snapshot.

Decision: v0.4.4d isolated backup engine implemented and local validation passed; actual Safari export acceptance pending. Account Linking remains NO-GO. Production migration remains prohibited.
