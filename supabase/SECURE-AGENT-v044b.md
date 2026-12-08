# v0.4.4b — Secure Agent Access proposal (not deployed)

## Decision
Keep the existing administrative Supabase plugin for DEV database maintenance only. Never connect it to production learning operations. A prior browser session ID, suffix, MD5 or chat confirmation is not proof of identity. The DEV adapter sets a simulated JWT subject in privileged SQL; RLS cannot protect against the admin connector itself.

Preferred architecture: a narrowly scoped LaLePro remote MCP plugin on a hosted HTTPS endpoint (evaluate a Supabase Edge Function; separate from GitHub Pages), using Supabase Auth OAuth 2.1 authorization-code + PKCE, account login/consent and validated user access tokens. ChatGPT obtains delegated access through its normal OAuth flow, not by pasting a password or JWT in chat. The MCP gateway forwards the user's JWT to Data API/RPC; no service_role, postgres connection or management API credential for study actions. Verify issuer, signature, expiration, expected resource/audience and registered client identity using documented metadata/JWKS; verify ChatGPT compatibility and audience handling in DEV before relying on it. If custom plugin access is unavailable in the user's plan/client, fallback is a browser-authenticated confirmation/commit page that receives the explicit lesson payload (not credentials) and uses existing Auth/RLS. Do not use administrative impersonation as fallback.

Supabase OAuth custom data scopes are not currently supported according to OAuth Flows docs checked 2026-12-08. Standard identity scopes do not restrict access to individual study tables. Enforce least privilege at the server AND in DB policies/function checks with verified client_id, auth.uid(), explicit consent/grant table, collection and action constraints. Revoke grants and verify them on every action; distinguish normal first-party web JWTs from registered agent JWTs. Protect existing RPC paths: apply grant checks inside private commit function or dedicated guarded API, not only the MCP handler. Do not allow direct table grants to bypass delegated read constraints. Use non-exposed schema for privileged internals, fixed search_path, explicit EXECUTE grants, no dynamic SQL. Validate authorization even on exact retries. No reliance on user-editable metadata. Rate limits, payload limits, replay protection, no token logging; record action, opaque identity, grant/client, session, result, timestamp without passwords/tokens.

## Proposed operations (no arbitrary SQL)
- get_profile: opaque profile reference from verified identity; no caller-provided owner_id.
- get_snapshot(collection): authorized versioned cards/settings/progress; only allowed collection.
- prepare_session(collection, cap): return immutable packet and server-generated session ID; persist envelope in private storage under owner and grant, no tokens.
- commit_session(session_id, actual_events, expected_revision): explicit user confirmation; validate packet and immutable receipt, reuse lp_commit_session transaction, compare candidate JSON inside transaction, reject stale/version conflicts, do not overwrite or auto-merge.
- get_receipt(session_id): same owner and current grant, minimal confirmation; exact retry returns existing receipt.
- revoke_agent_access: first-party authenticated UI; revocation blocks read and write including existing tokens; do not allow agent to grant itself access.

## DEV acceptance gates
Two real DEV identities through OAuth (not SET ROLE). Test A/B isolation, denied anonymous/expired/forged/wrong-client/wrong-project tokens, denied ungranted collection and action, direct REST/RPC bypass attempts, revocation of active token, stale/version conflict, duplicate and conflicting ID, concurrent requests, partial failure/rollback, log redaction, read/write consent, retry after reconnect. Confirm browser continuity and no impact on other profile. Only after these pass may production migration be considered. Actual OAuth enablement, endpoint deployment, database changes, plugin connection and pricing/plan availability require a separate implementation and user approval.

## Official references (checked 2026-12-08)
- https://supabase.com/docs/guides/auth/oauth-server
- https://supabase.com/docs/guides/auth/oauth-server/oauth-flows
- https://supabase.com/docs/guides/auth/oauth-server/token-security
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/api/docs/guides/custom-mcp-server
