# E4.5 Backup & Restore — candidate
Base: v044e4-autonomous-qa. DEV-041 only. No live restore, production data migration, or deployment.
Reuses exact Backup v2 blobs from e.2. AES-256-GCM, historical receipt replay, independent profile binding and exclusive private restore destination. Existing browser export remains plaintext and requires online authenticated history retrieval; protect it locally. No credentials in backups or Git.
New offline assessment checks exact source equality independently of committed history and local state. Even newer or identical history never grants write authorization. Missing local data is distinct from an empty local record.
Run:
    python -m pip install -r supabase/requirements-v044e2.txt
    python -m unittest discover -s supabase -p 'test_backup*.py' -v
    python supabase/backup_e45.py --key PRIVATE_KEY --profile TRUSTED_PROFILE BACKUP CURRENT_SOURCE
Use backup_v2.py keygen, pack, verify, restore and compare commands. Restore only to a new private directory; compare against independently obtained current authorized source. Keep keys separate.
Acceptance pending: CI, actual authenticated browser source-v2 export, encrypted roundtrip from that export, local draft/pending/archive parity, wrong key/profile and tamper rejection. No live overwrite or automatic outbox submission. E4.4 WebKit offline CI failure remains a separate unresolved gate.
