# Proposed Test pilot exclusions

One row is one exact identity or one parent with an exhaustive list of named children of the indicated kind. Commas between backticked identifiers separate independent children. The source column pins the first relevant definition or change. The baseline collision and dependency rules in the [comparison plan](test-structure-preparation-2026-11-30.md) apply to every entry. This is a proposed manifest for review.

| Kind | Identity | Source commit and migration |
|---|---|---|
| function | `b_wallet_api.booking(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `b_wallet_api.dispatch(text, jsonb)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `myfatoorah_test.capacity_basis_matches(private.billing_subscriptions, jsonb)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `myfatoorah_test.manager_api(text, jsonb)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `myfatoorah_test.provider_api(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `myfatoorah_test.view_attempt(myfatoorah_test.attempts)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `private.apple_probe_actor(uuid, uuid)` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| function | `private.apple_probe_snapshot(uuid)` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| function | `private.b_wallet_approval_checkout(uuid, jsonb)` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `private.b_wallet_approval_email()` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `private.b_wallet_change_state(uuid, text, text)` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `private.b_wallet_close_for_deletion(uuid[], text)` | `3fb4b1711ec5` · `20261124042442_b_wallet_deletion_guard.sql` |
| function | `private.b_wallet_credit(uuid, text, bigint, uuid, timestamp with time zone, timestamp with time zone)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `private.b_wallet_customer()` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `private.b_wallet_deletion_state(uuid[], timestamp with time zone)` | `3fb4b1711ec5` · `20261124042442_b_wallet_deletion_guard.sql` |
| function | `private.b_wallet_expire_approvals()` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `private.b_wallet_expire_lots()` | `3fb4b1711ec5` · `20261124042442_b_wallet_deletion_guard.sql` |
| function | `private.b_wallet_expiry(timestamp with time zone, integer)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `private.b_wallet_guard_approval()` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `private.b_wallet_kick_topups()` | `3fb4b1711ec5` · `20261124040731_b_wallet_topups.sql` |
| function | `private.b_wallet_lock(uuid)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `private.b_wallet_log_expiration(uuid, timestamp with time zone)` | `3fb4b1711ec5` · `20261124042442_b_wallet_deletion_guard.sql` |
| function | `private.b_wallet_member(uuid, uuid)` | `3fb4b1711ec5` · `20261124040731_b_wallet_topups.sql` |
| function | `private.b_wallet_refund_booking(uuid, uuid, bigint)` | `3fb4b1711ec5` · `20261124041708_b_wallet_booking_payments.sql` |
| function | `private.b_wallet_release(uuid, uuid)` | `3fb4b1711ec5` · `20261124040401_b_wallet_allocations.sql` |
| function | `private.b_wallet_reserve(uuid, uuid, bigint, timestamp with time zone, timestamp with time zone)` | `3fb4b1711ec5` · `20261124040401_b_wallet_allocations.sql` |
| function | `private.b_wallet_restore_spend(uuid, uuid, uuid, bigint, timestamp with time zone)` | `3fb4b1711ec5` · `20261124040401_b_wallet_allocations.sql` |
| function | `private.b_wallet_settlement_refund_guard()` | `3fb4b1711ec5` · `20261124043727_b_wallet_settlement_refund_guard.sql` |
| function | `private.b_wallet_spend(uuid, uuid, timestamp with time zone)` | `3fb4b1711ec5` · `20261124040401_b_wallet_allocations.sql` |
| function | `private.b_wallet_summary(uuid, timestamp with time zone, bigint)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `private.capture_cloud_test_email(jsonb)` | `3fb4b1711ec5` · `20261031131744_cloud_test_mailbox.sql` |
| function | `private.deletion_preview_without_wallet(uuid[])` | `3fb4b1711ec5` · `20261124042442_b_wallet_deletion_guard.sql` |
| function | `private.expire_apple_provider_probe()` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| function | `public.apple_provider_probe_service(text, jsonb)` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| function | `public.apple_web_acceptance_service(text, jsonb)` | `4553d6ea64c8` · `apple_web_acceptance.sql` |
| function | `public.b_wallet(text, jsonb)` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| function | `public.b_wallet_booking(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124042435_b_wallet_payment_approval.sql` |
| function | `public.b_wallet_cancel_service(jsonb)` | `3fb4b1711ec5` · `20261124042824_b_wallet_customer_cancellation.sql` |
| function | `public.b_wallet_topup_service(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124040731_b_wallet_topups.sql` |
| function | `public.cloud_test_mailbox(text, jsonb)` | `3fb4b1711ec5` · `20261031131744_cloud_test_mailbox.sql` |
| function | `public.manage_test_shop_payment_methods(uuid, text)` | `3fb4b1711ec5` · `20261124055053_upayments_shop_payment_methods.sql` |
| function | `public.myfatoorah_test_booking(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261125050017_myfatoorah_booking_payments.sql` |
| function | `public.myfatoorah_test_manager(text, jsonb)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `public.myfatoorah_test_provider(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| function | `public.subscription_simulator_service(text, jsonb)` | `3dafd76fbfdc` · `20261119101137_subscription_simulator_test_only.sql` |
| function | `public.subscription_test_checkout(text, jsonb)` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| function | `public.upayments_test_booking(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| function | `public.upayments_test_manager(text, jsonb)` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| function | `public.upayments_test_provider(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| function | `subscription_checkout_test.api(text, jsonb)` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| function | `subscription_simulator.api(text, jsonb)` | `3dafd76fbfdc` · `20261119101137_subscription_simulator_test_only.sql` |
| function | `upayments_test.booking_attempt_view(upayments_test.booking_attempts)` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| function | `upayments_test.booking_with_methods(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261125050017_myfatoorah_booking_payments.sql` |
| function | `upayments_test.booking_with_wallet(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261124055053_upayments_shop_payment_methods.sql` |
| function | `upayments_test.capacity_basis_matches(private.billing_subscriptions, jsonb)` | `3fb4b1711ec5` · `20261122144542_upayments_prorated_barber_places.sql` |
| function | `upayments_test.guard_booking_hold()` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| function | `upayments_test.kick_booking_payments()` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| function | `upayments_test.manager_api(text, jsonb)` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| function | `upayments_test.provider_api(text, uuid, jsonb)` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| function | `upayments_test.shop_online_enabled(uuid)` | `3fb4b1711ec5` · `20261124055053_upayments_shop_payment_methods.sql` |
| function | `upayments_test.shop_payment_method(uuid)` | `3fb4b1711ec5` · `20261124055053_upayments_shop_payment_methods.sql` |
| function | `upayments_test.view_attempt(upayments_test.attempts)` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| schema | `b_wallet_api` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| schema | `myfatoorah_test` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| schema | `subscription_checkout_test` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| schema | `subscription_simulator` | `3dafd76fbfdc` · `20261119101137_subscription_simulator_test_only.sql` |
| schema | `upayments_test` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| table | `myfatoorah_test.attempts` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| table | `myfatoorah_test.booking_invoices` | `3fb4b1711ec5` · `20261125050017_myfatoorah_booking_payments.sql` |
| table | `myfatoorah_test.booking_shops` | `3fb4b1711ec5` · `20261125050017_myfatoorah_booking_payments.sql` |
| table | `myfatoorah_test.capacity_quotes` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| table | `myfatoorah_test.fixture` | `3fb4b1711ec5` · `20261124150858_myfatoorah_sandbox.sql` |
| table | `private.apple_probe_challenges` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| table | `private.apple_probe_intents` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| table | `private.apple_probe_runtime` | `e81dccbd00bb` · `20261113235443_apple_provider_probe_test.sql` |
| table | `private.apple_web_acceptance` | `4553d6ea64c8` · `apple_web_acceptance.sql` |
| table | `private.b_wallet_accounts` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_admin_audit` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_allocations` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_holds` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_lots` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_movements` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_settings` | `3fb4b1711ec5` · `20261124040130_b_wallet_ledger.sql` |
| table | `private.b_wallet_topups` | `3fb4b1711ec5` · `20261124040731_b_wallet_topups.sql` |
| table | `private.cloud_test_emails` | `3fb4b1711ec5` · `20261031131744_cloud_test_mailbox.sql` |
| table | `subscription_checkout_test.fixtures` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| table | `subscription_checkout_test.offers` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| table | `subscription_checkout_test.orders` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| table | `subscription_checkout_test.quotes` | `cdeb5dd10657` · `20261119160857_subscription_demo_checkout_test_only.sql` |
| table | `subscription_simulator.requests` | `3dafd76fbfdc` · `20261119101137_subscription_simulator_test_only.sql` |
| table | `subscription_simulator.runs` | `3dafd76fbfdc` · `20261119101137_subscription_simulator_test_only.sql` |
| table | `upayments_test.attempts` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| table | `upayments_test.booking_attempts` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| table | `upayments_test.booking_fixture` | `3fb4b1711ec5` · `20261122153335_upayments_booking_pilot.sql` |
| table | `upayments_test.capacity_quotes` | `3fb4b1711ec5` · `20261122144542_upayments_prorated_barber_places.sql` |
| table | `upayments_test.fixture` | `3fb4b1711ec5` · `20261122132231_upayments_subscription_sandbox.sql` |
| table | `upayments_test.shop_payment_methods` | `3fb4b1711ec5` · `20261124055053_upayments_shop_payment_methods.sql` |

## Children on pilot-owned tables

| Parent | Kind | Exact child names |
|---|---|---|
| `myfatoorah_test.attempts` | column | `business_id`, `checkout_url`, `code_id`, `created_at`, `creation_claimed_at`, `id`, `invoice_id`, `last_checked_at`, `manager_id`, `quote`, `request_id`, `session_id`, `state`, `track_id` |
| `myfatoorah_test.attempts` | constraint | `attempts_business_id_fkey`, `attempts_business_id_request_id_key`, `attempts_check`, `attempts_code_id_fkey`, `attempts_invoice_id_fkey`, `attempts_invoice_id_key`, `attempts_manager_id_fkey`, `attempts_pkey`, `attempts_session_id_key`, `attempts_state_check`, `attempts_track_id_key` |
| `myfatoorah_test.attempts` | index | `attempts_business_id_request_id_key`, `attempts_invoice_id_key`, `attempts_pkey`, `attempts_session_id_key`, `attempts_track_id_key`, `myfatoorah_attempt_code`, `myfatoorah_attempt_history`, `myfatoorah_one_unresolved` |
| `myfatoorah_test.booking_invoices` | column | `attempt_id`, `create_claimed`, `invoice_id` |
| `myfatoorah_test.booking_invoices` | constraint | `booking_invoices_attempt_id_fkey`, `booking_invoices_invoice_id_key`, `booking_invoices_pkey` |
| `myfatoorah_test.booking_invoices` | index | `booking_invoices_invoice_id_key`, `booking_invoices_pkey` |
| `myfatoorah_test.booking_shops` | column | `enabled`, `shop_id` |
| `myfatoorah_test.booking_shops` | constraint | `booking_shops_pkey`, `booking_shops_shop_id_fkey` |
| `myfatoorah_test.booking_shops` | index | `booking_shops_pkey` |
| `myfatoorah_test.capacity_quotes` | column | `business_id`, `consumed_at`, `details`, `expires_at`, `id`, `manager_id` |
| `myfatoorah_test.capacity_quotes` | constraint | `capacity_quotes_business_id_fkey`, `capacity_quotes_manager_id_fkey`, `capacity_quotes_pkey` |
| `myfatoorah_test.capacity_quotes` | index | `capacity_quotes_pkey`, `myfatoorah_capacity_quotes_business`, `myfatoorah_capacity_quotes_manager` |
| `myfatoorah_test.fixture` | column | `branch_id`, `business_id`, `code_id`, `enabled`, `manager_id` |
| `myfatoorah_test.fixture` | constraint | `fixture_branch_id_fkey`, `fixture_business_id_fkey`, `fixture_code_id_fkey`, `fixture_manager_id_fkey`, `fixture_pkey` |
| `myfatoorah_test.fixture` | index | `fixture_pkey` |
| `private.apple_probe_challenges` | column | `consumed`, `created_at`, `expires_at`, `id`, `nonce_hash` |
| `private.apple_probe_challenges` | constraint | `apple_probe_challenges_nonce_hash_check`, `apple_probe_challenges_pkey` |
| `private.apple_probe_challenges` | index | `apple_probe_challenges_pkey` |
| `private.apple_probe_intents` | column | `before_data`, `cipher`, `created_at`, `exchange_submitted`, `expires_at`, `failure_kind`, `id`, `key_id`, `nonce`, `prepared_until`, `receipt_hash`, `revoke_submitted`, `session_id`, `state`, `subject`, `user_id` |
| `private.apple_probe_intents` | constraint | `apple_probe_intents_failure_kind_check`, `apple_probe_intents_pkey`, `apple_probe_intents_receipt_hash_check`, `apple_probe_intents_state_check` |
| `private.apple_probe_intents` | index | `apple_probe_intents_pkey` |
| `private.apple_probe_runtime` | column | `created_at`, `enabled`, `exchanges`, `expires_at`, `intent_id`, `revocations`, `singleton`, `spent` |
| `private.apple_probe_runtime` | constraint | `apple_probe_runtime_exchanges_check`, `apple_probe_runtime_pkey`, `apple_probe_runtime_revocations_check`, `apple_probe_runtime_singleton_check` |
| `private.apple_probe_runtime` | index | `apple_probe_runtime_pkey` |
| `private.apple_web_acceptance` | column | `before_data`, `expires_at`, `id`, `result`, `revoke_attempted`, `session_id`, `singleton`, `state`, `subject`, `target_user`, `token_attempted` |
| `private.apple_web_acceptance` | constraint | `apple_web_acceptance_id_key`, `apple_web_acceptance_pkey`, `apple_web_acceptance_singleton_check`, `apple_web_acceptance_state_check` |
| `private.apple_web_acceptance` | index | `apple_web_acceptance_id_key`, `apple_web_acceptance_pkey` |
| `private.b_wallet_accounts` | column | `closed_at`, `created_at`, `customer_id`, `id` |
| `private.b_wallet_accounts` | constraint | `b_wallet_accounts_check`, `b_wallet_accounts_customer_id_fkey`, `b_wallet_accounts_customer_id_key`, `b_wallet_accounts_pkey` |
| `private.b_wallet_accounts` | index | `b_wallet_accounts_customer_id_key`, `b_wallet_accounts_pkey` |
| `private.b_wallet_admin_audit` | column | `acted_at`, `actor_id`, `movement_id`, `operation`, `reason`, `request_hash`, `request_id`, `result` |
| `private.b_wallet_admin_audit` | constraint | `b_wallet_admin_audit_movement_id_fkey`, `b_wallet_admin_audit_operation_check`, `b_wallet_admin_audit_pkey`, `b_wallet_admin_audit_reason_check` |
| `private.b_wallet_admin_audit` | index | `b_wallet_admin_audit_pkey` |
| `private.b_wallet_allocations` | column | `amount_fils`, `hold_id`, `lot_id`, `refunded_fils`, `wallet_id` |
| `private.b_wallet_allocations` | constraint | `b_wallet_allocations_amount_fils_check`, `b_wallet_allocations_check`, `b_wallet_allocations_pkey`, `b_wallet_allocations_wallet_id_hold_id_fkey`, `b_wallet_allocations_wallet_id_lot_id_fkey` |
| `private.b_wallet_allocations` | index | `b_wallet_allocations_lot`, `b_wallet_allocations_pkey` |
| `private.b_wallet_holds` | column | `expires_at`, `id`, `spend_movement_id`, `state`, `wallet_id` |
| `private.b_wallet_holds` | constraint | `b_wallet_holds_check`, `b_wallet_holds_pkey`, `b_wallet_holds_state_check`, `b_wallet_holds_wallet_id_fkey`, `b_wallet_holds_wallet_id_id_key`, `b_wallet_holds_wallet_id_spend_movement_id_fkey` |
| `private.b_wallet_holds` | index | `b_wallet_active_holds`, `b_wallet_holds_pkey`, `b_wallet_holds_wallet_id_id_key` |
| `private.b_wallet_lots` | column | `credit_movement_id`, `expires_at`, `id`, `original_fils`, `remaining_fils`, `restores_lot_id`, `wallet_id` |
| `private.b_wallet_lots` | constraint | `b_wallet_lots_check`, `b_wallet_lots_original_fils_check`, `b_wallet_lots_pkey`, `b_wallet_lots_wallet_id_credit_movement_id_fkey`, `b_wallet_lots_wallet_id_fkey`, `b_wallet_lots_wallet_id_id_key`, `b_wallet_lots_wallet_id_restores_lot_id_fkey` |
| `private.b_wallet_lots` | index | `b_wallet_lots_pkey`, `b_wallet_lots_wallet_id_id_key`, `b_wallet_spend_order` |
| `private.b_wallet_movements` | column | `amount_fils`, `id`, `kind`, `occurred_at`, `reference`, `wallet_id` |
| `private.b_wallet_movements` | constraint | `b_wallet_movements_check`, `b_wallet_movements_kind_check`, `b_wallet_movements_pkey`, `b_wallet_movements_wallet_id_fkey`, `b_wallet_movements_wallet_id_id_key`, `b_wallet_movements_wallet_id_kind_reference_key` |
| `private.b_wallet_movements` | index | `b_wallet_movement_history`, `b_wallet_movements_pkey`, `b_wallet_movements_wallet_id_id_key`, `b_wallet_movements_wallet_id_kind_reference_key`, `b_wallet_reference_lookup` |
| `private.b_wallet_settings` | column | `accept_new_payments`, `enabled`, `expiry_months`, `singleton` |
| `private.b_wallet_settings` | constraint | `b_wallet_settings_check`, `b_wallet_settings_expiry_months_check`, `b_wallet_settings_pkey`, `b_wallet_settings_singleton_check` |
| `private.b_wallet_settings` | index | `b_wallet_settings_pkey` |
| `private.b_wallet_topups` | column | `amount_fils`, `checkout_url`, `created_at`, `id`, `movement_id`, `next_check`, `provider`, `provider_order`, `provider_session`, `provider_track`, `state`, `wallet_id` |
| `private.b_wallet_topups` | constraint | `b_wallet_topups_amount_fils_check`, `b_wallet_topups_check`, `b_wallet_topups_pkey`, `b_wallet_topups_provider_provider_session_key`, `b_wallet_topups_provider_provider_track_key`, `b_wallet_topups_state_check`, `b_wallet_topups_wallet_id_fkey`, `b_wallet_topups_wallet_id_movement_id_fkey` |
| `private.b_wallet_topups` | index | `b_wallet_topup_followup`, `b_wallet_topup_wallet`, `b_wallet_topups_pkey`, `b_wallet_topups_provider_provider_session_key`, `b_wallet_topups_provider_provider_track_key` |
| `private.cloud_test_emails` | column | `created_at`, `id`, `link`, `payload`, `recipient`, `subject` |
| `private.cloud_test_emails` | constraint | `cloud_test_emails_pkey` |
| `private.cloud_test_emails` | index | `cloud_test_booking_email_once`, `cloud_test_emails_pkey` |
| `subscription_checkout_test.fixtures` | column | `branch_id`, `business_id`, `code_id`, `enabled`, `manager_id` |
| `subscription_checkout_test.fixtures` | constraint | `fixtures_branch_id_fkey`, `fixtures_branch_id_key`, `fixtures_business_id_fkey`, `fixtures_code_id_fkey`, `fixtures_manager_id_fkey`, `fixtures_manager_id_key`, `fixtures_pkey` |
| `subscription_checkout_test.fixtures` | index | `fixtures_branch_id_key`, `fixtures_manager_id_key`, `fixtures_pkey` |
| `subscription_checkout_test.offers` | column | `business_id`, `code_id`, `remaining`, `value` |
| `subscription_checkout_test.offers` | constraint | `offers_business_id_fkey`, `offers_code_id_fkey`, `offers_pkey`, `offers_remaining_check`, `offers_value_check` |
| `subscription_checkout_test.offers` | index | `offers_pkey` |
| `subscription_checkout_test.orders` | column | `actor_id`, `quote_id`, `request_id`, `result` |
| `subscription_checkout_test.orders` | constraint | `orders_actor_id_fkey`, `orders_pkey`, `orders_quote_id_fkey`, `orders_quote_id_key` |
| `subscription_checkout_test.orders` | index | `orders_pkey`, `orders_quote_id_key` |
| `subscription_checkout_test.quotes` | column | `actor_id`, `business_id`, `consumed_at`, `data`, `expires_at`, `id`, `input` |
| `subscription_checkout_test.quotes` | constraint | `quotes_actor_id_fkey`, `quotes_business_id_fkey`, `quotes_pkey` |
| `subscription_checkout_test.quotes` | index | `quotes_pkey` |
| `subscription_simulator.requests` | column | `actor_id`, `created_at`, `input`, `request_id`, `result` |
| `subscription_simulator.requests` | constraint | `requests_actor_id_fkey`, `requests_pkey` |
| `subscription_simulator.requests` | index | `requests_pkey` |
| `subscription_simulator.runs` | column | `actor_id`, `created_at`, `id`, `label`, `revision`, `state`, `updated_at` |
| `subscription_simulator.runs` | constraint | `runs_actor_id_fkey`, `runs_label_check`, `runs_pkey`, `runs_revision_check`, `runs_state_check` |
| `subscription_simulator.runs` | index | `runs_pkey`, `subscription_simulator_owner` |
| `upayments_test.attempts` | column | `business_id`, `checkout_url`, `code_id`, `created_at`, `creation_claimed_at`, `id`, `invoice_id`, `last_checked_at`, `manager_id`, `quote`, `request_id`, `session_id`, `state`, `track_id` |
| `upayments_test.attempts` | constraint | `attempts_business_id_fkey`, `attempts_business_id_request_id_key`, `attempts_check`, `attempts_code_id_fkey`, `attempts_invoice_id_fkey`, `attempts_invoice_id_key`, `attempts_manager_id_fkey`, `attempts_pkey`, `attempts_session_id_key`, `attempts_state_check`, `attempts_track_id_key` |
| `upayments_test.attempts` | index | `attempts_business_id_request_id_key`, `attempts_invoice_id_key`, `attempts_pkey`, `attempts_session_id_key`, `attempts_track_id_key`, `upayments_attempt_code`, `upayments_attempt_history`, `upayments_one_unresolved` |
| `upayments_test.booking_attempts` | column | `account_checkout`, `agreement_id`, `appointment`, `approved_booking`, `barber_id`, `booking_data`, `capability_hash`, `checkout_url`, `created_at`, `hold_until`, `id`, `next_check`, `provider`, `provider_order_id`, `provider_refund_key`, `rate_id`, `receipt_id`, `refund_order_id`, `refund_state`, `session_id`, `shop_id`, `state`, `total_fils`, `track_id`, `wallet_fils`, `wallet_id`, `wallet_refund_preference` |
| `upayments_test.booking_attempts` | constraint | `booking_attempts_agreement_id_fkey`, `booking_attempts_capability_hash_key`, `booking_attempts_check`, `booking_attempts_check1`, `booking_attempts_pkey`, `booking_attempts_provider_check`, `booking_attempts_rate_id_fkey`, `booking_attempts_receipt_id_fkey`, `booking_attempts_refund_order_id_key`, `booking_attempts_refund_state_check`, `booking_attempts_state_check`, `booking_attempts_total_fils_check`, `booking_attempts_track_id_key`, `booking_attempts_wallet_id_fkey`, `booking_attempts_wallet_refund_preference_check` |
| `upayments_test.booking_attempts` | index | `booking_attempts_capability_hash_key`, `booking_attempts_pkey`, `booking_attempts_refund_order_id_key`, `booking_attempts_track_id_key`, `booking_payment_followup`, `booking_payment_holds` |
| `upayments_test.booking_fixture` | column | `enabled`, `shop_id` |
| `upayments_test.booking_fixture` | constraint | `booking_fixture_pkey`, `booking_fixture_shop_id_fkey` |
| `upayments_test.booking_fixture` | index | `booking_fixture_pkey` |
| `upayments_test.capacity_quotes` | column | `business_id`, `consumed_at`, `details`, `expires_at`, `id`, `manager_id` |
| `upayments_test.capacity_quotes` | constraint | `capacity_quotes_business_id_fkey`, `capacity_quotes_manager_id_fkey`, `capacity_quotes_pkey` |
| `upayments_test.capacity_quotes` | index | `capacity_quotes_pkey`, `upayments_capacity_quotes_business`, `upayments_capacity_quotes_manager` |
| `upayments_test.fixture` | column | `branch_id`, `business_id`, `code_id`, `enabled`, `manager_id`, `singleton` |
| `upayments_test.fixture` | constraint | `fixture_branch_id_fkey`, `fixture_business_id_fkey`, `fixture_code_id_fkey`, `fixture_manager_id_fkey`, `fixture_pkey`, `fixture_singleton_check` |
| `upayments_test.fixture` | index | `fixture_pkey` |
| `upayments_test.shop_payment_methods` | column | `method`, `shop_id` |
| `upayments_test.shop_payment_methods` | constraint | `shop_payment_methods_method_check`, `shop_payment_methods_pkey`, `shop_payment_methods_shop_id_fkey` |
| `upayments_test.shop_payment_methods` | index | `shop_payment_methods_pkey` |
