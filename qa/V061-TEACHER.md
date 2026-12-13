# v0.6.1 — offline teacher evidence foundation

Base: v0.5.5 activated personal profile, branch v050-personal-learning, 9f81faa3c2fe9cff3720fb94b52e3cb1f6f6f5d8. Owner reported two lessons; actual receipts and backup not inspected in this stage. No personal data in GitHub.

This branch adds a local-only Python report for an independently verified v0.5.5 archive. It does not change application, scheduler, Supabase, deployed build, or authentication. No Account Linking. The local export is plaintext and must remain protected; do not upload it to GitHub or CI.

Usage (on a private local machine; placeholders only):

    python teacher_report.py --personal --input /private/archive.json --owner EXPECTED_UUID --day YYYY-MM-DD --output /private/report.json

The existing independent historical verifier replays receipts and checks event ledger, catalog, expected owner, mode and settings history. Reports exclude owner/session identifiers, but contain personal learning results and remain private. Report file is new, exclusive, private on POSIX. No network calls. Checksum is integrity only, not provenance/authenticity. Report is based on the snapshot, not live status.

Metrics: first-pass self-ratings over all history and last seven calendar days, separate direction metrics, later-day recall (earliest first pass per direction on distinct days), later-day recall following difficulty, currently difficult cards, conservative advice (at least ten first-pass ratings before workload advice), scheduler-native next lesson preview. No measured pronunciation, proficiency or long-term retention claim. No automatic changes to settings; actual learning occurs in current application. An empty sample has null percentage, never zero or 100%.

CI uses synthetic histories only. This stage is a candidate until tests pass. Next: verify personal backup locally, then a browser-local report with explicit owner-controlled display/export, tests for same-day repeats and direction isolation; AI-generated conversational practice only via an explicitly authorized data path. No deployment until exact candidate acceptance.
