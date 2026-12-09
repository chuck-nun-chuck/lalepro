# e1/e2/e3 browser acceptance — pending physical execution

## Deployment prerequisites
- New dedicated Netlify project (or equivalent dedicated HTTPS static origin). Never switch the current GitHub Pages publishing branch. Confirm the actual origin, build ID, HTTPS, and exact artifact checksums before entering credentials. No public URL currently exists. Do not use any existing DEV or real learner profile. Site previews with different origins must fail closed; disable preview overlays, asset rewriting/minification and third-party script injection.
- Review and separately approve the candidate DB DDL and enroll two fresh confirmed synthetic Auth accounts in lalepro-dev. Do not send passwords in chat. Existing DEV-041 A/B remain at revisions 7/0. Do not reuse them for staging; existing profiles refused by enrollment candidate. The original current DEV source remains intact.
- Use Safari on iPhone plus a second independent browser/device; capture only sanitized statuses, build ID, revision/counts and synthetic exports, never credentials/UID/JWT. Baseline two new profiles revision 0; record before/after counts/digests for old A/B. Do not clear any existing DEV/browser learning data.
- Verify actual GET/HEAD responses of every asset, Content-Security-Policy, X-Frame-Options, nosniff, no-referrer, Permissions-Policy, COOP, HSTS over HTTPS and no-store. No API responses in CacheStorage. Verify worker scope is exactly staging origin root and status 7/7 verified bytes. Compare remote assets to SHA256SUMS. Check legacy Pages still loads its prior version and storage remains untouched.

## Functional and security matrix (all physical checks pending)

| ID | Action | Expected result |
|---|---|---|
| S-01 | Open approved stage origin and an unapproved copy | Exact e3/build; wrong origin stops before auth/IDB; no diagnostic controls or handlers |
| S-02 | Sign in with newly enrolled A; then ordinary nonmember | A own empty profile; nonmember denied before local profile access |
| S-03 | Sign out A, sign in B, check history/export; attempt cross-owner filters and writes using actual user REST token in controlled test harness | B own empty profile; A rows inaccessible; no direct DML, no unauthenticated, delegated or self-enrollment access |
| S-04 | Start a draft, rate one card, enable airplane mode and turn Wi-Fi off | Durable rating and offline local export while draft is open; no network writes |
| S-05 | Reload offline, then reconnect and sign in same user | Shell opens with locked login; offline auth unavailable; exact draft restored |
| S-06 | Finish while physically offline, reconnect | Frozen outbox; server applies once, exact receipt preserved |
| S-07 | Test network interruption after server acceptance in isolated test harness, not a production UI fault switch | Retry returns already_applied, no duplicate; if no controllable real network interruption, keep this physical scenario unverified |
| S-08 | Two same-origin tabs, then two independent contexts starting same base | stale tab cancelled; independent losing request gets STALE_REVISION; pending export then explicit archive; no silent rebase |
| S-09 | Operator changes cap/settings revision with CAS on a stage profile; keep interval schedule unchanged | old history row immutable, new version captured, stale settings commit denied; new session and old exact retry valid |
| S-10 | Export online with active draft and after commit; include a prior version, pending/archived conflict, original cap and receipt | exact registry and original receipts; missing version or wrong owner refused; plaintext export clearly labelled |
| S-11 | Use Backup v2 and independently held synthetic key, verify and restore into a new directory; rotate key | exact local/committed history and all metadata; wrong key/profile/tamper fails; existing targets untouched |
| S-12 | Verify logout, expired token, membership removal, unsupported Web Locks and failed storage/cache | no new authenticated write after denial, no token persisted, no state loss; explicit local export/stop; revoked membership may leave previously cached synthetic data until logout |
| S-13 | Upgrade to new pinned build, close old tabs, reload | new build-specific verified cache; unrelated caches and IDB not deleted |
| S-14 | Post-acceptance read-only DB verification | original DEV A/B unchanged; only authorized new staging profiles changed; no new OAuth clients or grants |

## Rules for final acceptance
Do not claim these passed from mocks or prior v044c.1 logs. e1/e2 code is inherited by e3 but must be accepted as the exact deployed build. No forced replay or deliberate server mutation from diagnostics in the release client. Actual user RLS/HTTP checks require secure handling of tokens in a trusted local test client, not chat. No live restore to active browser or DB. Any unexpected result blocks merge/Production Migration. Even after all stage checks, separate production project, immutable release and disaster recovery/ownership gates remain.
