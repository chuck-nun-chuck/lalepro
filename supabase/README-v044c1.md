# LaLePro v0.4.4c.1 — DEV offline shell fix

User's iPhone test: tab did not load offline; online re-login recovered saved draft or queue. Exact preservation of the two new ratings not yet explicitly confirmed. The browser's precise failure cause is not established.

The v044c worker only intercepted an exact allowlist of full URLs. A query on a navigation could bypass it. The prior UI treated any controlling worker as readiness without validating scope, version or complete cache. This DEV-only patch fixes those issues, not all possible Safari offline or storage eviction failures.

- Canonical cached index.html for navigations to the DEV directory or index.html, including query parameters. Other routes, POST, API, root app and external requests not intercepted. Exact static asset URLs only.
- Cache v044c-2 includes six static files. Activation removes only older DEV cache versions; IndexedDB and root app cache untouched. No API responses, passwords or tokens cached.
- Controller script URL checked, then MessageChannel handshake checks exact version 0.4.4c.1 and six successful cached assets. Missing controller, old worker, incomplete cache, timeout and registration error are not called ready. Status rechecked on pageshow, controllerchange and online.
- DB schema, IndexedDB name/records, learning engine, RPC and authentication unchanged. Online re-login after reload remains required. Do not clear browser data or reset DEV profile.

Tests: Node 22.16.0, four mocked Worker lifecycle/routing tests passed. Exact worker blob d5cf727c94104a3d6723d4282b08c2e0dce4de13; SHA-256 36e5380729055c0f7d50da4405cc0d8850931e7bef0e7718abb4707ef0b28a35. Seven separate mock checks of actual checkOfflineShell function passed: missing controller, root controller, wrong version, partial cache, full cache, timeout, postMessage error. App and worker syntax parsed. No actual Safari, service worker lifecycle, HTTP or DEV DB test in this patch. Existing application regression suites were not rerun.

Reproduce worker tests:
    node --test supabase/test_v044c1_shell.js

Device acceptance: keep unfinished synthetic draft. Close other DEV tabs, open exact DEV URL online in Safari; check v0.4.4c.1 header and wait for "офлайн-оболочка готова · кеш 6/6". If old version, allow online update and ordinary reload; do not clear site data. Turn airplane mode on and disable Wi-Fi. Test ordinary offline reload; expected shell and locked login, not offline authentication. Reconnect, sign into same DEV account; verify existing draft ID and rating count / next card. If failure persists report precise URL path, version, readiness status before disconnect and Safari error; don't report credentials. No actual progress transferred. Independent-device conflict acceptance is still pending. Account Linking remains NO-GO.
