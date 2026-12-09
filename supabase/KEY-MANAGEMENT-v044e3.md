# Backup v2 key custody and rotation (DEV-only)

## Ownership
- Generate each AES-256-GCM key on a trusted local machine with the existing backup_v2.py keygen command. It produces a random 32-byte binary regular file, mode 0600, exclusive creation. Never reuse an account password as key material. No key is created in this repository or stored by the staging site, IndexedDB, Supabase, GitHub, Netlify, chat, logs, or Dot.
- The user controls key custody. Keep the primary key in a private encrypted filesystem or suitable secure vault that can store binary secrets, and a separately protected recovery copy. Keep ciphertext backups in at least two independent locations. Store key references in a private inventory (opaque key ID, backup ID, expected profile binding, creation/rotation date, recovery location, retention status), not the raw key and not with the ciphertext. Never publish an owner identifier, plaintext export or profile binding.
- A profile fingerprint binds the backup to an expected profile, not to independent trusted server provenance. Obtain the expected binding independently from the authenticated authorized DEV context. Do not copy it from an untrusted backup as proof of ownership.
- Check every new backup by decrypting, replaying its exact historical receipts and restoring into a fresh private directory; compare against the expected current source. Offline restore does not authorize replacing any live snapshot.
- Access to plaintext source/restored-source is sensitive even if the backup envelope is encrypted. Use a private workspace outside any synchronized/public directories, and a trusted OS with restricted permissions. Do not assume deleting a file securely erases it from SSDs or snapshots.

## Rotation procedure
Rotate on suspected compromise, transfer of custody or scheduled policy review. Preserve the old encrypted archive and old key during the transition. Use a fresh key for a new generation of copies; do not overwrite original paths. Example placeholder paths from a trusted checkout:

    python supabase/backup_v2.py keygen /private/next-generation.lpkey
    python supabase/rotate_backup_v2.py --old-key /private/previous.lpkey --new-key /private/next-generation.lpkey --profile EXPECTED_HEX /private/original.lpbackup.json /private/rotated.lpbackup.json
    python supabase/backup_v2.py verify --key /private/next-generation.lpkey --profile EXPECTED_HEX /private/rotated.lpbackup.json
    python supabase/backup_v2.py restore --key /private/next-generation.lpkey --profile EXPECTED_HEX /private/rotated.lpbackup.json /private/new-restore-directory

The rotation utility verifies the old key and entire source, requires two distinct 32-byte keys, creates a fresh backup ID and nonce, encrypts under the new key, verifies before exclusive write and after readback. The original, keys, and existing target files are unchanged. A failure can leave a newly created incomplete output: retain the original and retry only to another unused path. Verify all archives and recovery copies before retiring any prior key. Rotation cannot revoke access to already copied ciphertext under a compromised old key. On compromise, contain access, investigate exposure and follow the approved incident and retention policy; do not silently delete evidence.

## Rehearsal and remaining gates
Python 3.13.5 / cryptography 46.0.4: test_rotate_backup_v2.py 2/2 passed with real AES-GCM, distinct keys, wrong-key/profile refusal, same-key refusal, existing path and symlink refusal, exact 12-rating history preserved. Backup v2 6/6 and v1 9/9 rerun PASS. Keys were temporary test data, not delivered or committed. No production key generated. No password-derived encryption, KMS integration, approved retention period, production key escrow, remote revocation, package-vulnerability scan or production disaster-recovery test is claimed.
