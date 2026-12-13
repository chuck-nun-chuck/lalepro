# AL.2 issuer feasibility spike — 2026-12-10

## Decision
Supabase Auth issue #2610 (RFC8707 resource indicator -> aud) is open as checked via GitHub API on 2026-12-10. Actual DEV authorization endpoint accepted correct/wrong/missing resource before consent; fixed audience hook passed only audience equality. Do not modify managed auth tables or treat hook as resource binding. Keep existing AL.2 diagnostic endpoint and all reader grants disabled.

## Local feasibility only
Pinned direct dependency oidc-provider 9.16.1, test-only in-memory adapter, randomly generated ephemeral signing key, synthetic accounts, localhost HTTP. Built-in devInteractions is deliberately enabled solely in the test fixture. It is not a deployable identity service; never publish this fixture. No personal data, no existing OAuth tokens, no Supabase connection, no external callback. CI install resolves transient dependencies; lockfile and dependency audit required before any public deployment.

## Candidate production-shaped DEV design (not implemented)
1. Isolated HTTPS issuer on new Vercel project or supported equivalent. Use oidc-provider and allowlisted exact resource; require S256 and exact registered callback. Reject native Supabase tokens at new resource server.
2. Disable devInteractions. Verify a first-party Supabase session for two explicitly enrolled synthetic accounts server-side (issuer, signature, audience, session/user identity); bind to provider interaction using server-side cookie/CSRF checks. Explicit consent. No refresh token or password persisted in frontend, no service_role key.
3. Durable atomic adapter with TTL, single-use code consumption, grant/replay revocation, transactional refresh rotation; shared state across serverless instances. Dedicated private DB/schema and narrowly scoped role; no learning database privileges. Review adapter concurrency, recovery, failover and grant deletion semantics. Keys stored server-side with rotation; never commit private keys.
4. MCP validates issuer, signature, aud, client, sub, scope, expiry and live grant/session. No real data path until verified. A separate data access layer must preserve subject isolation and immediate revocation, use minimal DB permissions and avoid forwarding first-party bearer tokens or broad service keys. Supabase external issuer interoperability remains an explicit gate, not assumed.
5. Tests before any personal enrollment: actual ChatGPT OAuth flow, both accounts, bad/missing resource and wrong callback, code replay and refresh races, revoked grants and access tokens, no direct bypass, first-party browser login unaffected, backup/rollback. Only then consider read-only summaries; controlled write separate.

No paid services, new external deployment, database changes or main-branch merge authorized by this spike. No production credentials. User action not required for local CI.
