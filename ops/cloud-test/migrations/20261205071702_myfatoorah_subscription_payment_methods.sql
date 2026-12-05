-- Hosted Test only. Lets a manager pay a subscription or extra places with any
-- MyFatoorah method Barber++ supports for direct payment: KNET, CARD,
-- APPLE_PAY, GOOGLE_PAY (owner request, 4 December 2026). Only the accepted
-- list changes; pricing, quotes, request IDs, invoices and capture rules are
-- untouched. The quote still binds the method, so a different method needs a
-- new quote. The Function only offers methods enabled on the MyFatoorah account.
begin;
do $$ declare definition text; original text := $q$payment_method not in ('KNET','CARD')$q$;
 updated text := $q$payment_method not in ('KNET','CARD','APPLE_PAY','GOOGLE_PAY')$q$; begin
 select pg_get_functiondef('myfatoorah_test.manager_api(text,jsonb)'::regprocedure) into definition;
 -- Already applied: change nothing.
 if position(original in definition)=0 and position(updated in definition)>0 then return; end if;
 if position(original in definition)=0 then raise exception 'Subscription payment method contract changed'; end if;
 if position(original in substr(definition, position(original in definition)+1))>0 then raise exception 'Payment method check is not unique'; end if;
 execute replace(definition, original, updated);
end $$;
notify pgrst,'reload schema';
commit;
