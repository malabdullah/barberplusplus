# Handoff state and unfinished work

Website and regression snapshot updated 27 November 2026, Asia/Kuwait. Native and infrastructure status below is dated 26 November. This is a dated orientation record,
not a live deployment dashboard or approval to resume another agent's work.
Update it after a verified release, hold/ownership change or handoff. Follow
[handoff](handoff.md) to refresh actual identities before acting.

## Documented baseline

| Component | Last verified/reported state | How to refresh |
|---|---|---|
| Website running production | Runtime `2e671ab` observed on 30 November (release workflow 46385740200 succeeded; signed-out pages verified). Earlier `dd9ba16`: delivered Admin location audit code and website health verified on 27 November | [Production verification](releases/admin-location-audit-2026-11-27.md) |
| Website documentation | Release records cover the 26 November city picker and the 27 November location audit fix | [Release index](releases/README.md) |
| Website PR enforcement | Main requires application, browser, database, dependency-review, secret-scan and documentation-review; dev requires documentation-review | Read GitHub branch protection/rulesets and PR results; preserve concurrent changes |
| Hosted Test | Isolated Worker/Supabase `qvkucvcjmojjbphlzlks`, retaining separate feature pilots | Read gated runtime and approved backend/migration identities; ask Website/Apps Manager for the current overlay and owner |
| iOS | Apps Manager/iOS report public 1.1.0 (33); staged 1.2.0 (34) is local/unuploaded and excludes wallet; installed Test 0.2.0 (62) has separately retained local-only deltas | Read native PRD/handoff and actual distribution receipts through Apps Manager |
| Android | Apps Manager reports Play 1.2.0 (15) installed/internal. Owner confirmed on 30 November that the app is live on Google Play, and the public listing opened that day; the published build was not inspected. General Live delivery is enabled and one Compact delivery/tap was verified. Play 15 source and consolidated Test 38 checkpoint are local-only; Test 41 is not reproducible from a clean clone | Read native PRD/handoff and current Apps Manager receipt; do not infer a rollout |
| Native documentation | Separate PRD/AGENTS/templates/checkers merged into main/dev; real missing-declaration FAIL and corrected PASS verified | Native repos and coordinator receipt; private-repository plan currently blocks mandatory protected-branch enforcement |
| Backups | Nightly encrypted off-host cycle at 03:15 Kuwait with isolated restoration verification; last success not freshly inspected by this documentation task | Original private successful receipt and backup/recovery runbook, not this policy table |
| Full regression | Closed 27 November on hosted Test. All 311 applicable website variants passed, nine excluded; refunds outside scope. The Admin browser retest passed after MFA. | [Closure and evidence](testing/runs/20261127T051710Z-all-roles/README.md) |

Documentation activation evidence: Website [PR 178](https://github.com/malabdullah/barberplusplus/pull/178)
and [PR 179](https://github.com/malabdullah/barberplusplus/pull/179). Native
[iOS PR 45](https://github.com/malabdullah/barberplusplus-ios/pull/45),
[iOS PR 46](https://github.com/malabdullah/barberplusplus-ios/pull/46),
[Android PR 18](https://github.com/malabdullah/barberplusplus-android/pull/18) and
[Android PR 19](https://github.com/malabdullah/barberplusplus-android/pull/19)
require owner-granted private-repository access. Native handoff integration is recorded in [iOS PR 47](https://github.com/malabdullah/barberplusplus-ios/pull/47) and [iOS PR 48](https://github.com/malabdullah/barberplusplus-ios/pull/48), plus [Android PR 20](https://github.com/malabdullah/barberplusplus-android/pull/20) and [Android PR 21](https://github.com/malabdullah/barberplusplus-android/pull/21). Website handoff validation and final source identity are recorded in [PR 180](https://github.com/malabdullah/barberplusplus/pull/180). Later handoff-only commits can
supersede these document SHAs without changing the recorded application release.

## Active and held work

| Work | Owner / next source | Boundary |
|---|---|---|
| Website and shared backend changes | Website agent, native requests routed through Apps Manager | Use hosted Test; production actions remain separately authorized |
| Native iOS work and release state | iOS through Apps Manager | Preserve accepted build/device/signing/store scopes; staged does not mean public |
| Native Android delivery/verification | Android and Website through Apps Manager | Separate owner-approved Live push verification passed: one announcement to Compact build 15, tap opened Favourites, original preferences restored on device/backend. Website/Apps Manager verified original database firewall restoration and SSH closure at 12:47:34 Kuwait on 26 November; one Android announcement, zero iOS, original opt-out restored on both ends. Booking scheduler ran successfully without creating a booking or sending a booking alert |
| B-Wallet, MyFatoorah, online/payment-choice pilots (MyFatoorah is the only gateway; UPayments removed 2 Dec 2026) | Website Test branches and native Test scope via Apps Manager | Payments run on hosted Test only, MyFatoorah sandbox. Per the 3 Dec release receipt (release run 47089141106), PR 203 put the payments-off code on `main` and Live (newer than the production baseline row above): Live payments are disabled, Account shows B-Wallet · Soon and Live checkout is pay at the shop. iOS Test 61/62 wallet work is isolated and requires its approved local-only delta transfer. Local/unuploaded staged iOS 34 excludes wallet. No Live payment activation or public native distribution follows from this work. |
| Written visit reviews, Help Center, Feature Requests | Product/owner future scope | Deferred; star ratings and Contact Support do not imply these features shipped |
| Native mandatory merge protection | Owner's GitHub account plan | Current private-repository plan limit; checks run but cannot block merges through protected branch/ruleset enforcement; no billing/visibility changes authorized |
| New machine/agent access | Owner and Apps Manager | Destination not selected; access/key migration and verification are a separate approved operation |

Local-only workspace/unfinished-work details and access categories are retained in
`.coordination-private/handoff-workspace-manifest.json` and
`.coordination-private/handoff-transfer-checklist.md`. Ask the coordinator for the
minimum relevant part. They include local state unavailable from a clean clone;
no public document should contain secret values or the private inventory itself.

## Known limitations and decision ownership

- The [city-picker release](releases/city-picker-2026-11-26.md) passed its
  anonymous Live booking smoke. The existing Super Admin session in the shared
  in-app browser received a customer-discovery rejection; the unchanged shared
  token/role boundary is a separate follow-up, not evidence of a public outage.
  Owner sessions were preserved. No payment pilot or native change was released.
- This documentation pass is not a fresh all-feature acceptance, security audit,
  backup restore, real provider login, push send or deployment health campaign.
- A native repository clone alone does not reproduce installed iOS Test 62, Android Play 15/Test 38/Test 41 or every staged artifact: reconcile the platform-owned local-only source/build manifests before retiring the original Mac. No clean-machine build, custody transfer or signing transfer was performed for documentation acceptance. Checkpoint recovery on another machine is unverified unless its platform owner supplies an existing receiving-side proof; a source hash alone is insufficient.
- Actual Apple/Google prompts and native device behavior require their own real
  evidence; synthetic/unit success alone does not prove provider acceptance.
- Historical feature docs retain their original observations. Read their notices,
  the current PRD and version-matching code before treating a statement as current.
- Exact private access and independent recovery-key custody cannot be tested by
  exporting credentials during a documentation review. The owner/coordinator must
  approve a destination and transfer/verification scope.
- A dirty worktree, unmerged branch or private receipt belongs to its current
  task owner. Do not clean, merge or resume it based only on this snapshot.

## Refresh checklist

Record observation date/time zone, source ref, frontend release, backend/Functions
and migration identity, native build/channel/publication status, active task owner,
holds, actual backup/restore proof age and remaining verification gaps. Store only
nonsecret summaries here. Keep exact private IDs, data and access evidence in the
coordinator's private records. Update relevant PRD status only with appropriate
release evidence; documentation review is not release approval.
