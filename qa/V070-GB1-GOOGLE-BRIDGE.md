# LaLePro v0.7 Google Bridge — GB.1
Date: 2026-12-10. Base: v0.7.3 candidate, branch v070-automation-dot.
Decision: explore a Google Sheets relay instead of a bespoke MCP OAuth issuer. Suspend further custom issuer work while testing this approach; preserve AL branches and diagnostic gates. No production release, merge, database changes, grant, secret, personal data or automation modification at this stage.

## Architecture
Supabase stays authoritative. Only confirmed committed sessions (never draft/pending) can be exported through a future server-side retryable worker. Google Sheets is a derived, private exchange surface, not an authoritative backup or grade store. Start one-way with aggregates; writeback later under a separate approval gate. Use a user-owned private synthetic workbook, explicitly share only that workbook with a dedicated service identity if server transport is accepted. Do not share by link, expose a Google credential in browser JS, grant broad Drive access to the exporter or send Supabase credentials to Google. Use existing infrastructure if feasible; no additional paid services authorized. Google authentication remains necessary, but no LaLePro OAuth issuer or native MCP is required for this relay.

## GB.1 connectivity gate
Fixture: qa/google-bridge/gb1-fixture.json (synthetic only).
1. Owner connects official Google Drive app in ChatGPT; verify supported Sheets actions.
2. Create private workbook LaLePro GB1 DEV; tabs Sessions, Probe. Write fixture rows via connector; numeric cells numeric, RAW values when available. Read them back, validate expected aggregates, challenge and exact row count. Write distinct nonce to Probe and re-read. Test repeat write does not introduce duplicates; never use production files.
3. Dot reads same workbook and independently returns challenge and computed aggregates. No inferred PASS from chat.
4. Existing scheduled task context must separately demonstrate an actual read (prefer temporary one-time synthetic probe, explicitly approved and removed/disabled after test; do not change real tasks yet). Do not assume chat permissions apply in scheduled context. Verify no file access without connector; record errors without sensitive logs.
5. Check access is private and document permission/revoke behavior. If read works but write or scheduling fails, record exact limitation and evaluate read-only or manual fallback; do not claim full GO.

## GB.2 proposed, not implemented
Dedicated service identity limited to user-owned export workbook; server-side secret storage or supported workload identity; no keys in Git/Sheets/client. Obtain data from narrow validated export boundary (no broad service_role credential by default); protect owner binding, minimal aggregate projection and delivery status. Deduplicate using stable event IDs/revision and deterministic ranges or serialized reconciliation; prevent stale revisions replacing newer snapshots, use RAW input, retry after failures, mark stale exports. Verify two synthetic profiles, no cross-profile leakage, failure/retry/restart and revocation. Keep learning commit independent from export success.
GB.3: read-only teacher and Dot; scheduled evidence. GB.4: separate validated proposal import, no automatic grade or settings mutation, existing revision/idempotency and approval gates. GB.5: privacy, offline/retry, rollback, physical acceptance.
 
## Current state
Branch and synthetic fixture prepared. Google Drive connection/action availability, workbook, real read/write, Dot and scheduled tests not yet verified. No personal data processed.
References: https://help.openai.com/en/articles/10929079-google-drive-app-and-setup-in-chatgpt ; https://developers.google.com/workspace/sheets/api/guides/values .
