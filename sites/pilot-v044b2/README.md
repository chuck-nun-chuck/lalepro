# LaLePro DEV Reader v0.4.4b2 — sanitized source

The private Sites pilot was deployed and its two MCP tools were called from ChatGPT Plus. The server is a static mock: it has no Supabase connection or actual learning data. The package version is 1.0.0; the tool-reported LaLePro version is 0.4.4b2. The supplied report confirmed private hosting; the separate sharing-list query failed, so anonymous Site access has not been independently tested.

## Reproduce locally
Node.js 22+; no npm dependencies. Run `sha256sum -c source.sha256`, `bash build.sh`, then `node --test test.mjs worker.test.mjs`. The build intentionally excludes private deployment bindings. The original handler and Worker code and tests are unchanged. Deployment uses the existing private Site configuration, not a duplicate plugin.

## Acceptance
The original three SHA-256 checks matched. On Node 22.16.0 all 11 tests passed after building (six handlers and five Worker tests). Both live tool calls succeeded in the prior chat; `get_status` returned read-only/mock/live=false; `get_demo_progress` returned DEV-041/revision 3/sessions 3/ratings 17/mock/live=false. An unexpected collection argument was rejected by the installed tool schema. The counters are invented. No OAuth or actual database read was performed by this pilot. See `lalepro-oauth-read-only.md` for the original next-stage design; see `supabase/README-v044b3.md` (relative to repository root) for updated authorization work.

Private Site URL, project identifier, plugin and release IDs, deployment commit and hosting configuration are omitted. No credentials, account identifiers or real progress are included.
