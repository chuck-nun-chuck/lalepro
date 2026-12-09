# Identity Probe v0.4.4b3.1 — sanitized diagnostic source

NO-GO for Account Linking. The deployed owner-only Site v4 was tested with synthetic tokens only. See TEST-REPORT.md. HMAC does not authenticate the incoming identity header. Gateway replacement of client-supplied identity headers and exclusive Worker ingress remain unverified. Do not enable get_progress, store real OAuth tokens, or enroll clients.

This public copy replaces the private Site origin and DEV JWKS URL with synthetic placeholders in code/tests and omits the private hosting binding. The local build deliberately does not produce a deployable Site configuration. Preserve the existing private Site if later authorized; no new deployment from this archive. Report is sanitized; the original supplied archive and report remain unchanged.

Reproduce (Node 22.16+ with SQLite enabled):

```sh
sha256sum -c SHA256SUMS
bash build.sh
node --experimental-sqlite --test test.mjs worker.test.mjs identity-probe.test.mjs
```

Only synthetic data and mocked HTTPS are used by local tests. The original deployed results are recorded separately in TEST-REPORT.md.
