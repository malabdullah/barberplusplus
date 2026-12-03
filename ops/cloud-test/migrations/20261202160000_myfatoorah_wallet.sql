begin;
-- Move B-Wallet to MyFatoorah on hosted Test (owner decision 2026-12-02).
-- Requires 20261202150000_myfatoorah_booking_refunds.sql.
--
-- 1. New top-ups are MyFatoorah top-ups. The provider-neutral top-up service
--    now also reports the provider and amount to the Function, so the
--    MyFatoorah worker never checks a pre-switch UPayments top-up.
-- 2. MyFatoorah bookings may use wallet funds: wallet-only payments complete
--    without a gateway, and wallet plus card charges MyFatoorah only for the
--    card part. The existing provider-neutral engine reserves, spends,
--    releases and refunds the wallet part exactly as before.
alter table private.b_wallet_topups alter column provider set default 'myfatoorah';

do $$ declare definition text; replaced text; begin
 select pg_get_functiondef('public.b_wallet_topup_service(text,uuid,jsonb)'::regprocedure) into definition;
 replaced:=replace(definition,
  $o$return jsonb_build_object('id',p_id,'state',topup.state,'sessionId',topup.provider_session);$o$,
  $n$return jsonb_build_object('id',p_id,'state',topup.state,'sessionId',topup.provider_session,
        'amountFils',topup.amount_fils::text,'provider',topup.provider);$n$);
 if replaced=definition then raise exception 'B-Wallet reconcile contract changed'; end if;
 execute replaced;
end $$;

do $$ declare definition text; replaced text; step record; begin
 select pg_get_functiondef('public.myfatoorah_test_booking(text,uuid,jsonb)'::regprocedure) into definition;
 if position('refundDue' in definition)=0 then raise exception 'Apply the MyFatoorah refund migration first'; end if;
 for step in select * from (values
  -- Wallet funds are no longer refused.
  ($o$  if not exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled)
    or coalesce((p_data->>'wallet_fils')::bigint,0)<>0 then raise exception 'UPAYMENTS_NOT_AVAILABLE'; end if;$o$,
   $n$  if not exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled) then raise exception 'UPAYMENTS_NOT_AVAILABLE'; end if;$n$),
  ($o$result:=upayments_test.booking_with_methods(p_action,p_id,case when p_action='approval-checkout' then p_data||jsonb_build_object('wallet_fils',0) else p_data-'wallet_fils' end);$o$,
   $n$result:=upayments_test.booking_with_methods(p_action,p_id,case when p_action='approval-checkout' then jsonb_build_object('wallet_fils',0)||p_data else p_data end);$n$),
  ($o$update upayments_test.booking_attempts set provider='myfatoorah',wallet_id=null where id=p_id and wallet_fils=0;$o$,
   $n$update upayments_test.booking_attempts set provider='myfatoorah' where id=p_id and state='creating';$n$),
  -- Slots offer wallet payment where the shared engine allows it.
  ($o$return result||jsonb_build_object('payment_provider','myfatoorah','wallet_payment',false,$o$,
   $n$return result||jsonb_build_object('payment_provider','myfatoorah',
    'wallet_payment',coalesce((result->>'wallet_payment')::boolean,false) and exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled),$n$),
  -- MyFatoorah is paid only the card part.
  ($o$or (p_data->>'totalFils')::bigint is distinct from a.total_fils then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
  p_data:=p_data||jsonb_build_object('providerOrderId'$o$,
   $n$or (p_data->>'totalFils')::bigint is distinct from a.total_fils-a.wallet_fils then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
  p_data:=p_data||jsonb_build_object('providerOrderId'$n$),
  ($o$return jsonb_build_object('id',a.id,'sessionId',invoice,'totalFils',a.total_fils,'holdUntil',a.hold_until,'state',a.state,$o$,
   $n$return jsonb_build_object('id',a.id,'sessionId',invoice,'totalFils',a.total_fils,'externalFils',a.total_fils-a.wallet_fils,'holdUntil',a.hold_until,'state',a.state,$n$),
  -- A wallet-only payment completes without a gateway.
  ($o$elsif p_action not in ('read','failed','defer','refund-review') then raise exception 'INVALID_REQUEST';$o$,
   $n$elsif p_action not in ('read','failed','defer','refund-review','wallet-capture') then raise exception 'INVALID_REQUEST';$n$)
 ) v(old_text,new_text) loop
  replaced:=replace(definition,step.old_text,step.new_text);
  if replaced=definition then raise exception 'MyFatoorah booking contract changed near: %', left(step.old_text,60); end if;
  definition:=replaced;
 end loop;
 execute definition;
end $$;
notify pgrst,'reload schema';
commit;
