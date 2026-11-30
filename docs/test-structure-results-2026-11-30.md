# Hosted Test structure comparison · 30 November 2026

**Both clean replays passed. Neither reproduced the complete hosted Test catalog.** All 536 approved pilot identities exist exclusively on Test against both baselines. All other differences remain visible. Structural equivalence is on hold.

| Compared with hosted Test | Release migrations replayed | Matching records | Exact Test-only pilots | Other Test-only records | Shared records with differences | Replay-only records |
|---|---:|---:|---:|---:|---:|---:|
| Test carrier `3fb4b17` | 169 | 6,251 | 536 | 1,476 | 131 | 15 |
| GitHub main `2e671ab` | 171 | 6,418 | 536 | 1,296 | 144 | 95 |

A catalog record can describe a table, a child, a grant, a security setting or a dependency. Several records can describe the same underlying change. The 536 entries comprise five schemas, 30 tables, 62 routine signatures and 439 named children. Both comparisons found zero stale entries and zero collisions with replay objects. Security and dependency records for pilot objects were kept visible.

## Findings for the owners

| Finding | What the evidence establishes | Disposition |
|---|---|---|
| Execution rights on 12 shared public routines | Both clean replays permit anonymous execution on all 12. Hosted Test permits it on none. For the authenticated role, both replays permit all 12 and Test permits four. The service role has execution rights on all 12 in all three inventories. A database execution privilege alone does not establish an externally accessible operation. | Claude to design the intended reproducible grants with Website review. Attribute the differences to migrations, default privileges or managed bootstrap before deciding on a patch. |
| Customer booking history | The two private reader definitions differ from both replays. Earlier definition checks established the relevant behavior: the release sources cap all three history reads at 50 and Test removes that cap. Both native apps filter the returned visits. | Keep both readers and callers under review. Apps Manager owns native impact. No customer history was queried. [Definition evidence](test-structure-preparation-2026-11-30.md) |
| Android notifications, account and maintenance | The carrier replay lacks the Test Android transport objects. The main replay includes two Android acceptance tables absent from hosted Test and differs in registration and delivery definitions. Test has maintenance and review records outside the release migration set. | Website and Apps Manager to reconcile the Android contracts and maintenance source custody. No push, sign-in, recovery or deletion operation was exercised. |
| B-Wallet and booking | The Test copy of the original deletion preview matches both replay definitions after restoring only the routine's declared name for the fingerprint. Its deployed wrapper differs. Payment columns, booking and settlement triggers, and the email-job constraint remain visible. | Original preview definition verified. Preserve separate review of its access, wrapper, callers and shared payment changes. |
| Admin booking and barber policies | The four Admin/Agent read policies on the two tables match the carrier. They differ from main, which lacks the policy migration included in dev through PR 195. | Expected branch difference. This result is not a production release receipt. |
| Managed bootstrap | PostgreSQL image version, the nine installed extension names, versions and schemas, and the shared role attribute fingerprints match. Role membership, default privileges, platform ACLs and parts of the Auth, Storage, Realtime and network bootstrap differ. The CI-only Functions bootstrap is also visible. | Exact managed-bootstrap parity remains unproven. Website retains these differences separately from application changes. No privilege normalization was applied. |

Every remaining nonmatching record has an explicit hold and reviewer in the private per-object inventory. These holds preserve open questions. They do not assert that each difference needs a new migration.

## Reproducibility and evidence

- Hosted Test was inspected in one read-only catalog statement at **21:46:03 Kuwait time**. It returned 9,223 unique records from project `qvkucvcjmojjbphlzlks`. The inventory contains identities and SHA-256 fingerprints. The aggregate snapshot file fingerprint is `113b72ad506410e20eb0c0b2bd7036860165b592c7ab4a6805842a0dad9ada69`.
- Fresh GitHub runners replayed the sorted release migrations under `supabase/migrations`. Seed files were disabled. Both jobs checked the applied ledger versions against every filename. The carrier was `3fb4b1711ec528d4ab69a2ddebd4252d351cfb19`; main was `2e671abcdd6ba3958a4cb0fffb033d9af1eb925e`. The SHA-256 digests of their respective ordered file-checksum manifests are `3bb368bf02b9812ce9f7c362bafa5f25896e40ff23b06677785a24573721a9d8` and `6b6adfae1fdf30c4c7cf90379a7cffa47278707ddaae5164b6e46f97964b22b7`. [Successful CI replays and artifacts](https://github.com/malabdullah/barberplusplus/actions/runs/46487960235)
- Both CI databases reported PostgreSQL 17.11 on Supabase image `17.11.0.011` with local Docker image ID `sha256:7bd84e6a1d5322c7b864b9751873a0ac50f48df3f20a776e88114eadb2948fc0`. Test management metadata reported the same image version and the Test catalog reported 17.11. The managed image digest was not exposed. A preliminary run used the CLI default 17.6 and was superseded.
- The collector covered public, private and auxiliary schemas, app-owned triggers on platform objects, platform object ACLs, role memberships, and publication membership. The comparator omits physical TOAST identifiers and groups database-generated foreign-key trigger dependency fingerprints by parent and trigger direction. It preserves their multiplicity. Catalog dependencies describe PostgreSQL-recorded edges. Dynamic routine references and client behavior require separate evidence. A definition fingerprint difference can also reflect formatting or settings. [Collector](https://github.com/malabdullah/barberplusplus/blob/86c8c51/ops/structure-review/catalog.sql) · [Offline comparison](https://github.com/malabdullah/barberplusplus/blob/ebde5a8/ops/structure-review/compare.py)
- The private evidence directory `Project Manager/.private/test-structure-20261130/` contains the hosted fingerprints, both synthetic receipts, per-object dispositions, and `pilot-fingerprints.csv` as a separate appendix. Its pilot appendix fingerprint is `2877bf4479d6b16928af45741d1202e6b070b4a607ae27d5091aaeae5836a4b0`. It contains no customer records or hosted routine bodies. [Exact pilot list](test-structure-pilot-objects.md)
- The run used hosted Test catalog reads and disposable CI databases. It did not touch Live, create the proposed maintenance backup, edit a hosted ledger, deploy, or merge.

## Carrier counts by schema

| Scope | Match | Listed pilot only | Changed | Other Test only | Replay only |
|---|---:|---:|---:|---:|---:|
| [cluster] | 67 | 0 | 0 | 2 | 1 |
| auth | 53 | 0 | 3 | 4 | 0 |
| b_wallet_api | 0 | 3 | 0 | 9 | 0 |
| cron | 14 | 0 | 0 | 0 | 0 |
| extensions | 228 | 0 | 51 | 0 | 0 |
| graphql | 1 | 0 | 0 | 0 | 0 |
| graphql_public | 3 | 0 | 0 | 0 | 0 |
| myfatoorah_test | 0 | 79 | 0 | 92 | 0 |
| net | 5 | 0 | 1 | 0 | 2 |
| pgbouncer | 6 | 0 | 1 | 0 | 0 |
| private | 3887 | 225 | 28 | 992 | 0 |
| public | 1894 | 16 | 31 | 119 | 3 |
| realtime | 17 | 0 | 10 | 6 | 0 |
| secure | 17 | 0 | 0 | 0 | 0 |
| settlement_api | 12 | 0 | 0 | 0 | 0 |
| shop_handover | 7 | 0 | 0 | 0 | 0 |
| shop_publishing | 7 | 0 | 0 | 0 | 0 |
| storage | 17 | 0 | 5 | 6 | 2 |
| subscription_billing | 6 | 0 | 1 | 0 | 0 |
| subscription_checkout_test | 0 | 52 | 0 | 60 | 0 |
| subscription_simulator | 0 | 26 | 0 | 32 | 0 |
| supabase_functions | 0 | 0 | 0 | 0 | 7 |
| upayments_test | 0 | 135 | 0 | 154 | 0 |
| vault | 10 | 0 | 0 | 0 | 0 |

## Carrier counts by kind

| Scope | Match | Listed pilot only | Changed | Other Test only | Replay only |
|---|---:|---:|---:|---:|---:|
| column | 1030 | 216 | 3 | 170 | 0 |
| column access | 5 | 0 | 0 | 0 | 0 |
| constraint | 496 | 149 | 1 | 66 | 0 |
| default access | 3 | 0 | 0 | 0 | 3 |
| dependency | 2216 | 0 | 14 | 720 | 0 |
| effective routine access | 285 | 0 | 12 | 102 | 0 |
| extension | 9 | 0 | 0 | 0 | 0 |
| function | 280 | 62 | 17 | 40 | 0 |
| function security | 297 | 0 | 0 | 102 | 0 |
| index | 329 | 74 | 0 | 27 | 0 |
| membership | 26 | 0 | 0 | 1 | 1 |
| platform ACL | 304 | 0 | 62 | 16 | 9 |
| platform bootstrap | 9 | 0 | 6 | 0 | 2 |
| policy | 157 | 0 | 0 | 4 | 0 |
| publication | 3 | 0 | 1 | 0 | 0 |
| relation access | 123 | 0 | 0 | 49 | 0 |
| role | 32 | 0 | 0 | 1 | 0 |
| routine access | 284 | 0 | 13 | 102 | 0 |
| row security | 116 | 0 | 0 | 45 | 0 |
| schema | 8 | 5 | 0 | 0 | 0 |
| schema access | 6 | 0 | 2 | 5 | 0 |
| sequence | 4 | 0 | 0 | 2 | 0 |
| sequence settings | 4 | 0 | 0 | 2 | 0 |
| table | 116 | 30 | 0 | 15 | 0 |
| trigger | 106 | 0 | 0 | 5 | 0 |
| view | 3 | 0 | 0 | 2 | 0 |

## Main counts by schema

| Scope | Match | Listed pilot only | Changed | Other Test only | Replay only |
|---|---:|---:|---:|---:|---:|
| [cluster] | 67 | 0 | 0 | 2 | 1 |
| auth | 53 | 0 | 3 | 4 | 0 |
| b_wallet_api | 0 | 3 | 0 | 9 | 0 |
| cron | 14 | 0 | 0 | 0 | 0 |
| extensions | 228 | 0 | 51 | 0 | 0 |
| graphql | 1 | 0 | 0 | 0 | 0 |
| graphql_public | 3 | 0 | 0 | 0 | 0 |
| myfatoorah_test | 0 | 79 | 0 | 92 | 0 |
| net | 5 | 0 | 1 | 0 | 2 |
| pgbouncer | 6 | 0 | 1 | 0 | 0 |
| private | 4058 | 225 | 37 | 812 | 80 |
| public | 1890 | 16 | 35 | 119 | 3 |
| realtime | 17 | 0 | 10 | 6 | 0 |
| secure | 17 | 0 | 0 | 0 | 0 |
| settlement_api | 12 | 0 | 0 | 0 | 0 |
| shop_handover | 7 | 0 | 0 | 0 | 0 |
| shop_publishing | 7 | 0 | 0 | 0 | 0 |
| storage | 17 | 0 | 5 | 6 | 2 |
| subscription_billing | 6 | 0 | 1 | 0 | 0 |
| subscription_checkout_test | 0 | 52 | 0 | 60 | 0 |
| subscription_simulator | 0 | 26 | 0 | 32 | 0 |
| supabase_functions | 0 | 0 | 0 | 0 | 7 |
| upayments_test | 0 | 135 | 0 | 154 | 0 |
| vault | 10 | 0 | 0 | 0 | 0 |

## Main counts by kind

| Scope | Match | Listed pilot only | Changed | Other Test only | Replay only |
|---|---:|---:|---:|---:|---:|
| column | 1083 | 216 | 5 | 115 | 10 |
| column access | 5 | 0 | 0 | 0 | 0 |
| constraint | 509 | 149 | 5 | 49 | 7 |
| default access | 3 | 0 | 0 | 0 | 3 |
| dependency | 2277 | 0 | 16 | 657 | 30 |
| effective routine access | 291 | 0 | 12 | 96 | 6 |
| extension | 9 | 0 | 0 | 0 | 0 |
| function | 287 | 62 | 16 | 34 | 6 |
| function security | 302 | 0 | 1 | 96 | 6 |
| index | 337 | 74 | 0 | 19 | 2 |
| membership | 26 | 0 | 0 | 1 | 1 |
| platform ACL | 304 | 0 | 62 | 16 | 9 |
| platform bootstrap | 9 | 0 | 6 | 0 | 2 |
| policy | 153 | 0 | 4 | 4 | 0 |
| publication | 3 | 0 | 1 | 0 | 0 |
| relation access | 128 | 0 | 0 | 44 | 2 |
| role | 32 | 0 | 0 | 1 | 0 |
| routine access | 290 | 0 | 13 | 96 | 6 |
| row security | 119 | 0 | 0 | 42 | 2 |
| schema | 8 | 5 | 0 | 0 | 0 |
| schema access | 6 | 0 | 2 | 5 | 0 |
| sequence | 4 | 0 | 0 | 2 | 0 |
| sequence settings | 4 | 0 | 0 | 2 | 0 |
| table | 119 | 30 | 0 | 12 | 2 |
| trigger | 106 | 0 | 0 | 5 | 1 |
| view | 4 | 0 | 1 | 0 | 0 |
