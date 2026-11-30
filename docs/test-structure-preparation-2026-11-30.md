# Test database reconciliation follow-up · 30 November 2026

## Customer booking history

**Live caps customer booking history at 50 appointments.** On 30 November 2026, one read-only system catalog query counted each recognized date/time-ordered history read and checked whether its next clause imposed the 50-row cap. All three Live reads have the cap. The released migration sources agree with Live. Hosted Test omits the cap at these same three sites.

| Live routine | Ordered history reads | Reads capped at 50 |
|---|---:|---:|
| `public.customer_account_api(text,jsonb)` | 0 (delegates to the private API) | 0 |
| `private.customer_account_api(text,jsonb)` | 1 | 1 |
| `private.customer_account_api_customer(text,jsonb)` | 2 | 2 |

The check inspected definitions on the database server and returned only counts and presence flags. It read no customer rows. After the query, Hostinger showed the original firewall profile active, the temporary profile inactive, and its five original rules matching the pre-check list. The access and cleanup took under one minute.

**Apps Manager assessment.** Both native clients filter the appointments already returned to them. iOS release source `cfb3619`, `BarberCustomer/AccountView.swift` lines 700–702, applies the Past tab and date range locally. Android release source `8bf51c0`, `core/CustomerData.kt` line 77 and `features/CustomerDataScreens.kt` lines 49–64, does the same and shows an empty state when there are no matches. A cap upstream can make an older owned appointment inaccessible in Past and in actions launched from that visit. A date-range search can appear empty even when an older visit exists. This is a visibility issue. Neither the number of affected accounts nor a loss of booking records follows from a definition check. Keep both reader definitions and the public dispatcher in the comparison. After a separately approved fix, a synthetic account with more than 50 appointments and a known older visit would test the boundary on both clients.

## Four missing maintenance sources

These entries belong to one recoverable account-cleanup tool. Website owns the backend and recovery material. Apps Manager reviews impacts on account access and retained booking history. The private rehearsal draft requires a server-side caller, an allowlisted Super Admin, an enabled environment and a verified authenticator session at AAL2. The operator prepares a batch with explicit target and protected accounts, verifies custody of an encrypted archive, and can then erase or restore the scoped data. A customer, barber, manager or ordinary Admin has no operator role in that design. Current operator identities, enablement and actual use have not been inspected.

| Hosted Test entry | What the change does | Live evidence |
|---|---|---|
| 20261118082956 · core | Introduces the guarded gateway, batch and event records, recovery receipts and protected scope. | Live has `public.account_maintenance_gateway(text,jsonb)` and `private.maintenance_batches`. |
| 20261118084233 · qualify scope | Corrects how the gateway resolves its target and protected scope. Later entries replace the gateway. | Live has the gateway and `private.maintenance_scope(jsonb)`. The historical revision is unverified. |
| 20261118084447 · local names | Corrects the scope, collection and locking helpers used to capture and protect a batch consistently. | Live has the scope helper, `private.maintenance_collect(jsonb)` and `private.maintenance_lock_scope(jsonb)`. Exact bodies are unverified. |
| 20261118090820 · restore repair | Updates the gateway and schema fingerprint used during restoration and introduces repair records. | Live has the gateway, a routine named `private.maintenance_schema_hash` and the `private.maintenance_code_repairs` relation. |

All seven distinct maintenance object checks returned present. The Live result establishes their installation. Enablement, usage, exact historical revision and custody remain unverified. The Test ledger inventory at `4cc3fe3` and the private draft fingerprint `baf984401` explain the roles of the components. The four source gaps remain open.

**Proposed private backup.** With separate approval, Website should export just these four ordered migration statement arrays with version, order, byte lengths, source project and per-entry SHA-256. Include a signed manifest that can be checked offline. Stream the package directly into authenticated encryption using the recovery custodian's public recipient key. Store ciphertext in two access-controlled, versioned private locations, with recovery keys held separately. Have a second custodian decrypt a copy in a private workspace and check each original length, order and digest. Record only the custody reference and validation outcome in the reconciliation record. Keep customer rows, operational batch archives, Auth data and secrets out of this source backup. The backup has not been created.

## Prepared structure comparison

The approved run is complete. [Results, holds and replay receipts](test-structure-results-2026-11-30.md)

The [object manifest](test-structure-pilot-objects.md) pins five pilot schemas, 30 tables, 62 exact routine signatures and 439 named table children. The identities come from the payment and mailbox carrier at `3fb4b17` and the pinned Apple QA and subscription pilot sources identified per row. Routine signatures and child identifiers were resolved using Test system catalogs. This preparation did not run a replay or diff.

1. In a separately started CI job, replay only the release migration set from the pinned carrier tree on a clean database with the same PostgreSQL major version, extensions, roles and platform bootstrap. Pin the current release baseline explicitly and record both Git SHAs and the ordered migration checksums. Keep the hosted Test inventory at a recorded consistent read-only snapshot. Use no application rows or fixture data.
2. Compare all application-owned schemas, including **private** and **public**, plus application-owned triggers, grants and dependencies on platform objects. Match on object kind, qualified identity, input types for routines, and parent for child objects. Compare table shape and security, expressions, defaults, sequences, indexes, views, constraint validation, trigger behavior, policy commands and roles, function settings, effective and default grants, ownership, publication membership and dependencies. Normalize logical role names only through a reviewed mapping. Keep grants to anonymous or application roles visible.
3. Use the manifest only for objects that exist exclusively on Test. Any identity also present in clean replay is always compared. An exact schema or table entry covers that identity alone. Every unlisted child, overload, ownership change, cross-boundary dependency or permission change requires review. Keep pilot fingerprints in a separate appendix. Report missing manifest entries as stale. A matching name never waives a changed baseline object.
4. Keep shared changes visible, including the two payment columns on public.bookings, its payment guards and email trigger, the email-job kind constraint, the refund trigger on private.settlement_journals, and the private deletion-preview wrapper. Compare the original deletion-preview logic against its renamed pilot copy as well. Android push and enrollments, native passkeys, booking history, geographic fixtures, recoverable maintenance and any mixed or unproven objects have **zero exclusions**. Classify unexplained differences separately. Never turn a failed comparison green by extending the list automatically.
5. Website reviews payments, sandbox subscriptions and Test mail capture. Website and Apps Manager review the Apple QA objects and any shared native dependency. Reapprove entries when a source pin changes, a pilot ships or an owner retires it. Before accepting a comparison, review every shared difference and every exclusion, report counts by kind and schema, and resolve or explicitly hold unexplained differences. Publish only reviewed identifiers, hashes and categories. A clean structural comparison cannot establish payment behavior or booking retention.

## PR 195

The PR body now records the PRD decision, engineering guidance decision, feature status and Test release evidence. The PRD remains accurate because existing Admin totals and access are being repaired. The [new GitHub documentation check passed](https://github.com/malabdullah/barberplusplus/actions/runs/46482869952/job/142074575602) on the existing head `8e5568c`.
