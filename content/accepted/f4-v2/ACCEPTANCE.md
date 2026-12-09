# LaLePro v0.4.4f.4 — Content Acceptance / candidate v2

Date: 2026-12-09. Baseline `d5a41f03943ae5583920f53f76a873add18639d2`. Scope: educational catalog review and offline engine acceptance only. No real progress or database migration, no deployment, no change to the original Library files, original v1 archive, repo `cards.json`, `settings.json`, or the engines.

## Provenance and review

Original Content Development Agent archive SHA-256 `5b76b6dab83f999b2e22042ea48e401108f5ac03ae82ac14f08013ca3f1bbe9d`; 14 entries in source checksums verified and all 11 separately stored JSON modules were byte-identical to ZIP members. Original cafe catalog and settings match Git blob IDs `9b90f762323f7185388ae81b910921b6d5433c04` and `dd36024e5537a0d55ca2b9036a46c95432f09fec`. Library engine is an older snapshot; acceptance uses hardened Python `58e9521b96540c13940c3396e8f5db7269548e2d` and personal deployed JS `d21addfc24726e45378524140fbbc63a30878032`.

All 550 new headings, intended meanings, example sentences and translations were read and editorially checked against Spain-oriented conversational use, gender, articles, agreement, register, natural phrasing, reverse-direction cue clarity and the intended practical situation. 37 cards changed, 513 unchanged. Preserve all IDs, levels, types, topic links, sources and existing schema. Only text/meaning/examples were edited; `content_version` increased from 1 to 2 on changed cards. No new ID, no deleted card. `manifest_v2.json` records exact old and new fields and rationale for every edit, the original and revised hashes, and the counts. Reversing the patch reconstructs all 11 source module hashes. The 50 cafe cards are unchanged, including their original content versions. The merged candidate retains the original collection ID `ES-CAFE-A1` so a future *authorized, versioned* migration can preserve identity. This is not authorization to migrate now.

| Module | A1 | A2 | Changed |
|---|---:|---:|---:|
| Introductions/socializing | 41 | 9 | 3 |
| Shopping | 38 | 12 | 3 |
| City/transport | 37 | 13 | 3 |
| Housing | 38 | 12 | 4 |
| Daily routine | 37 | 13 | 2 |
| Dog walks | 37 | 13 | 6 |
| Health/pharmacy | 38 | 12 | 3 |
| Documents/public offices | 35 | 15 | 3 |
| Car/service | 34 | 16 | 2 |
| Work | 37 | 13 | 4 |
| Phone/utilities | 38 | 12 | 4 |
| New total | 410 | 140 | 37 |
| Original cafe | 50 | 0 | 0 |
| Merged | 460 | 140 | 37 |

## Linguistic decisions and limits

- A1/A2 labels are project-level pedagogical classifications for receptive/lexical chunks, not a certified CEFR classification per expression or evidence of learner proficiency. Some examples include grammatical material above the target lemma's level; the learner is not required to produce the example. No level reassignment or automatic progression. Modules retain 20 words, 15 chunks, 15 phrases. Twelve themes, total 240/180/180. `tú`/`usted` and masculine/feminine forms remain explicit in the Spanish text; do not silently infer that one grammatical gender fits every speaker.
- Examples and Russian cues should teach one contextual sense; acceptable alternative natural translations and Spanish synonyms remain possible. No blanket claim that all synonyms/semantic equivalences can be detected mechanically. Related word/chunk/phrase pairs such as `la fiebre` and `tener fiebre`, `el billete` and `un billete de ida`, or `el tique` and the request to give a receipt are intentional compositional practice, not identical entries. Contextual overlaps are not new IDs merely for reuse. Suggested existing cafe IDs for checkout/toilet requests can be reused later; no working topic links changed.
- Check references consulted during this audit: Instituto Cervantes PCIC and CEFR (https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/indice.htm and https://cvc.cervantes.es/ensenanza/biblioteca_ele/marco/cap_03.htm); Ministry of Health TSI identification card (https://www.sanidad.gob.es/areas/saludDigital/tarjetaSanitariaSNS/home.htm); INE floor-numbering terminology (https://ine.es/censo/es/glosario.html); RAE student dictionary `caducidad`, `docena` (https://temporalweb.asale.org/diccionario-estudiante/caducidad and https://temporalweb.asale.org/diccionario-estudiante/docena); FundéuRAE `rúter` (https://www.fundeu.es/recomendacion/ruter-adaptacion-de-router/). The agent's v1 report supplied additional dictionary/corpus checks. No independent exhaustive corpus attestation of every line or fabricated frequency ranks. Health and administrative examples are language practice, not clinical or legal advice.

## Offline reproducibility and exact engine parity

Run from repository root: `python qa/f4-content-acceptance.py --candidate content/accepted/f4-v2`. The Node runner `qa/f4-content-parity.mjs` uses the exact pinned personal engine, replays all planned synthetic sessions and compares hashes of common plan fields (JS omits Python's optional `recent_known_ratio`) and complete progress after each step; Python additionally asserts adaptive-ratio behavior. Neither test reads progress.json nor accesses the network. All input objects checked against mutation during replay. Full historical state reconstructed by both engines. Negative checks: stale revision, unknown card, conflicting session ID, and corrupted history.

Local run: PASS 75 scenarios, 126 synthetic sessions and 5,780 events per engine, 296 negative checks per engine, exact common-field plan/progress parity, coverage 1,200 distinct ID+direction pairs in merged 600-card catalog and 1,100 pairs in the eleven standalone new modules. Levels A1/A2 tested separately in forward, reverse and mixed modes. Ratings known/hard/unknown, remedial reserve and exact retry tested. Default cafe-only settings plan identical on empty synthetic state, not actual learner history. The local workspace did not have the public v041 fixture file; repo CI includes it in duplicate cross-check. Synthetic runtime state exists only in memory. Catalog duplicate check: 0 duplicate IDs or normalized ES/RU labels across 600 (case/diacritics/punctuation and Spanish leading article normalization). The public synthetic fixture is separate from the learner catalog. No inspection of private progress or closed databases.

## Release decision boundaries

Educational candidate accepted locally, repository CI still must verify the exact committed artifacts. No direct import into either database or application. Current personal application deliberately accepts only synthetic `DEV-041` catalog and synthetic note; personal database settings/catalog versions are immutable in the accepted foundation. Therefore real catalog admission needs a separate reviewed migration, historical version/receipt handling, settings selection UI or operator procedure, backup/recovery acceptance, physical iPhone test, and explicit real-data authorization. No runtime policy weakened to accept this candidate. Account Linking excluded; previous WebKit emulation FAIL and password breach protection warning remain open for real release. No DEV/master changes. Original v1 and working data preserved.
