# LaLePro v0.4.4c.1 — browser acceptance (2026-12-09)

Decision: GO for v0.4.4d Backup & Restore, DEV only. The ten agreed core recovery checks passed, based on user-reported iPhone Safari behavior and independent read-only lalepro-dev SQL verification. This is not a production release or comprehensive security acceptance. Account Linking remains NO-GO.

## Observations

| Check | Evidence |
| --- | --- |
| Outbox recovery after reload | User log: restored local draft or queue, Auth + DEV-041 + IndexedDB, RPC applied; session 70b823bc-b5ba-4ab3-9c1f-99e184024dd0, revision 4, six ratings. |
| Online re-authentication | Successful after reload and after restoring network; offline login deliberately unavailable. |
| Recovered session synchronization | Revision 3 to 4, sessions 3 to 4, events 17 to 23; server receipt, event log and summary matched. |
| Lost acknowledgement simulation | User log: restored outbox and RPC already_applied for 41e2ae57-f227-4977-9d84-f1d47b3535ce, revision 5. This is acknowledgement discard, not proven packet loss. |
| Idempotency | Revision 4 to 5, one session and four unique events added; total 5 sessions/27 events. |
| Integrity | Both profile snapshots, relational events, session receipts and reader summaries matched. B remained revision 0 with unchanged digest. |
| Same-browser competing tabs | User log: RECOVERED: другая вкладка изменила запись. Действие отменено; проверьте состояние и повторите. Cloud revision 5 and digests unchanged. |
| Physical offline shell | Initial v044c reload failed. After v044c.1, user reported login shell opened offline. No offline auth. Offline diagnostic timed out; on reconnection Online · офлайн-оболочка готова · кеш 6/6. |
| Unfinished draft recovery | User explicitly confirmed ratings made in airplane mode survived reload and online re-login. |
| Independent browser contexts | User reported ordinary-tab outbox 3351bf46-353b-47db-961c-fa9a5214f48e then STOP conflict: STALE_REVISION. SQL confirmed zero server sessions/events for that ID. Two legitimate subsequent sessions at revisions 6 and 7 contained four and three ratings. |

## Verified database baseline

At end of acceptance, DEV-041 has exactly two profiles, revisions 7 and 0, seven total sessions and 34 events. Revision 7 progress PostgreSQL jsonb::text MD5 978c44f4fe037e2cb70145a034d8dc24; revision 0 c107365746ed8f49520c8afbf64e1012. Both catalog/settings remain version 1/revision 0. No registered reader clients or grants. No production data. SQL verification was read-only. MD5 here identifies prior PostgreSQL snapshots; backup integrity uses SHA-256 instead.

## Remaining limitations

- Offline worker status timeout despite shell loading; online cache 6/6. No root cause established for initial Safari failure or timeout.
- Independent storage contexts tested on one iPhone; two physical devices not separately tested.
- Actual local export and archive of the conflicting pending item not yet confirmed. Preserve/export the item before explicit archive; do not clear storage. No automatic rebase.
- No offline first login or offline authentication after reload; no background sync with app closed; OS eviction remains possible.
- Production migration and Sites OAuth remain blocked. No user identifiers, credentials, actual learner progress or private deployment IDs in this report.
