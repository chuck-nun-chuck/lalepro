# v0.6.AL.1 — Direct OAuth feasibility (2026-12-10)

Decision: separate branch from v060-ai-teacher at 4138fbeaf0e9a97e8b33985edd0309caff4e44dd. DEV only; no personal project, no writes, no token vault and no trust in Sites identity headers. Previous Sites NO-GO stays in force.

## Gate A: transport on the owner's existing Plus account
A dedicated synthetic, unauthenticated stateless MCP transport probe is deployed as Supabase DEV Edge Function `lalepro-al1-probe`. No database calls or secrets. `verify_jwt=false` is intentional ONLY for this public synthetic probe. It rejects Authorization headers on POST, exposes one read-only tool `get_linking_probe`, and returns `account_linked:false, live_data:false`. No actual OAuth here. Do not send passwords, tokens or user data.

Owner: Plugins > + > Add custom MCP server; name LaLePro AL.1 DEV; endpoint https://mbciqpgsyxgamdxxlwtw.supabase.co/functions/v1/lalepro-al1-probe ; select No authentication (for this probe only). Review risk warning and discovered tool, install privately, call get_linking_probe in a new chat. If menu unavailable or denied, record exact error, do not upgrade subscription or bypass platform. Remove this temporary connection after testing.

## Gate B: resource-bound OAuth (not enabled)
Supabase's documented default OAuth access token audience is authenticated, NOT the MCP URL. OpenAI requires exact resource binding and resource parameter on authorization/token requests. Evaluate registered dedicated client + custom access token hook in DEV, preserving existing claims and ordinary browser sessions, with actual resource mismatch/replay tests. Verify Data API compatibility and enforce signed client_id plus per-user revocable grants, exact issuer/audience, expiry, signature, nonanonymous subject. Deny direct REST/RPC writes and all unrelated reads. Prior v044b3 reader and SQL may be reused only after fresh audit. No dynamic registration until policy/allowlist and redirect handling are verified. No access tokens passed into tools. No service role key in runtime. No relaxation to aud=authenticated; if resource binding cannot be proved, stop.

## Acceptance
A: actual ChatGPT Plus discovery and tool call. B: two synthetic accounts with different data, approved client vs wrong client, cross-user denial, wrong issuer/audience, ordinary browser token, forged identity header, expiry, revocation (including existing access token), denied writes, refresh and reauth, direct bypass. Confirm callback, PKCE S256, state and exact redirect. C: independent review before personal activation. No automatic scheduled access assumption.

References:
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://developers.openai.com/plugins/build/auth
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://supabase.com/docs/guides/auth/oauth-server/token-security
- https://supabase.com/changelog/45468-breaking-change-oauth-token-endpoint-will-return-http-200-instead-of-201

Status: Edge Function deployment returned ACTIVE v1; actual ChatGPT Plus availability and OAuth unverified. No production changes. No merge or Pages deployment.
