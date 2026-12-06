import { strict } from 'node:assert';
import { createCustomerBookingHandler } from './handler.ts';
const assert = (condition: unknown, message = 'Assertion failed') => { if (!condition) throw Error(message); };
const make = (overrides = {}) => createCustomerBookingHandler({ environment: 'test', appUrl: 'http://localhost:5173', publicUrl: 'http://127.0.0.1:55321', secret: 'local-test-secret-which-is-over-thirty-two-characters', catalog: async () => ({ branches: [] }), booking: async (_action, data) => ({ id: data.id, price: 5 }), ...overrides });
const request = (body: unknown, origin = 'http://localhost:5173') => new Request('http://127.0.0.1:55321/functions/v1/customer-booking', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const selection = { branchId: '10000000-0000-4000-8000-000000000011', barberId: '30000000-0000-4000-8000-000000000111', serviceIds: ['20000000-0000-4000-8000-000000000111'], date: '2026-11-01', time: '10:00' };

Deno.test('booking rejects a phone owned by staff or a shop with a stable contact error', async () => {
  const handler=make({booking:async()=>{throw Error('23505 PHONE_IN_USE');}});
  const response=await handler(request({action:'slots',...selection}));
  assert(response.status===409);assert(JSON.stringify(await response.json())===JSON.stringify({error:'PHONE_IN_USE'}));
});

Deno.test('public statistics project only nonnegative counts and keep origin protection', async () => {
  const handler = make({ statistics: async () => ({shops:0,monthlyBookings:18,barbers:9,privateRows:['not public']}) });
  const response = await handler(request({action:'statistics'}));
  assert(response.status === 200);
  assert(JSON.stringify(await response.json()) === JSON.stringify({shops:0,monthlyBookings:18,barbers:9}));
  assert((await handler(request({action:'statistics'},'https://foreign.example'))).status === 403);
});
Deno.test('failed or invalid statistics never fabricate zero counts or expose errors', async () => {
  for (const statistics of [async () => {throw Error('private database details');}, async () => ({shops:-1,monthlyBookings:0,barbers:0})]) {
    const response = await make({statistics})(request({action:'statistics'}));
    assert(response.status === 503);
    assert(JSON.stringify(await response.json()) === JSON.stringify({error:'UNAVAILABLE'}));
  }
});

Deno.test('customer booking is disabled in production and for nonlocal backends', async () => {
  for (const config of [{ environment: 'production' }, { publicUrl: 'https://backend.example.test' }, { appUrl: '' }, { publicUrl: '' }]) {
    assert((await make(config)(request({ action: 'catalog' }))).status === 404);
  }
});
Deno.test('customer booking rejects foreign origins, invalid requests, and oversized bodies', async () => {
  const handler = make();
  assert((await handler(request({ action: 'catalog' }, 'https://foreign.example.test'))).status === 403);
  assert((await handler(request({ action: 'book', ...selection, serviceIds: ['bad'] }))).status === 400);
  assert((await handler(request({ action: 'catalog', padding: 'a'.repeat(9000) }))).status === 413);
});
Deno.test('activated production supports guest details proof without exposing the Test phone-code simulator', async () => {
  const handler = make({ environment: 'production', productionEnabled: true, appUrl: 'https://shop.example.test', publicUrl: 'https://auth.example.test' });
  const proof = await handler(request({ action: 'guest-proof', name: 'Customer', phone: '50000099', countryCode: '+965' }, 'https://shop.example.test'));
  assert(proof.status === 200);
  const body = await proof.json();
  assert(typeof body.verification === 'string' && !('testCode' in body));
  for (const action of ['request-code', 'verify-code']) assert((await handler(request({ action }, 'https://shop.example.test'))).status === 404);
  assert((await handler(request({ action: 'catalog' }, 'http://localhost:5173'))).status === 403);
});
Deno.test('verification binds the booking to the verified name and phone, never client prices', async () => {
  let received: Record<string, unknown> = {};
  const handler = make({ booking: async (_action: string, data: Record<string, unknown>) => { received = data; return { id: data.id }; } });
  assert((await handler(request({ action: 'book', ...selection }))).status === 401);
  const challenge = await (await handler(request({ action: 'request-code', name: 'Test Customer', countryCode: '+965', phone: '50000099' }))).json();
  assert(typeof challenge.testCode === 'string');
  assert((await handler(request({ action: 'verify-code', challenge: challenge.challenge, code: '000000' }))).status === 400);
  const proof = await (await handler(request({ action: 'verify-code', challenge: challenge.challenge, code: challenge.testCode }))).json();
  assert((await handler(request({ action: 'book', ...selection, verification: proof.verification + 'tampered' }))).status === 401);
  assert((await handler(request({ action: 'book', ...selection, verification: proof.verification, phone: '99999999', name: 'Forged', price: 0, duration: 5 }))).status === 200);
  assert(received.phone === '50000099' && received.name === 'Test Customer');
  assert(!('price' in received) && !('duration' in received));
});
Deno.test('slot conflicts get a recoverable response', async () => {
  const handler = make({ booking: async () => { throw Error('23P01 overlapping appointments'); } });
  assert((await handler(request({ action: 'slots', ...selection }))).status === 409);
});

const verifiedRequest = async (handler: ReturnType<typeof make>) => {
  const challenge = await (await handler(request({ action: 'request-code', name: 'Test Customer', countryCode: '+965', phone: '50000099' }))).json();
  const proof = await (await handler(request({ action: 'verify-code', challenge: challenge.challenge, code: challenge.testCode }))).json();
  return () => request({ action: 'book', ...selection, verification: proof.verification });
};
for (const code of ['40P01', '40001']) {
  Deno.test(`rolled-back ${code} booking retries once with the same verified identity`, async () => {
    const attempts: string[] = [];
    const handler = make({ booking: async (_action: string, data: Record<string, unknown>) => {
      attempts.push(JSON.stringify(data));
      if (attempts.length === 1) throw Error(`${code} transaction aborted`);
      return { id: data.id };
    } });
    const book = await verifiedRequest(handler);
    const response = await handler(book());
    assert(response.status === 200);
    assert(attempts.length === 2 && attempts[0] === attempts[1]);
  });
}
Deno.test('a conflict after transaction retry follows normal slot recovery', async () => {
  let attempts = 0;
  const handler = make({ booking: async () => { attempts++; throw Error(attempts === 1 ? '40P01 deadlock detected' : '23P01 overlapping appointments'); } });
  const book = await verifiedRequest(handler);
  const response = await handler(book());
  assert(response.status === 409 && attempts === 2);
  assert((await response.json()).error === 'SLOT_UNAVAILABLE');
});
Deno.test('persistent rollback is bounded and unrelated errors never replay a booking', async () => {
  for (const code of ['40P01', 'UNAVAILABLE']) {
    let attempts = 0;
    const handler = make({ booking: async () => { attempts++; throw Error(code); } });
    const book = await verifiedRequest(handler);
    assert((await handler(book())).status === 503);
    assert(attempts === (code === '40P01' ? 2 : 1));
  }
});
Deno.test('account booking uses live customer identity and rejects proofs after session revocation', async () => {
  let active = true; let writes = 0;
  const handler = make({ customer: async (token: string) => active && token === 'customer-token' ? {id:'customer',session_id:'session',name:'Account Name',phone:'50000099',countryCode:'+965'} : null,
    booking: async (_action: string, data: Record<string,unknown>) => {writes++;assert(data.name==='Account Name' && data.phone==='50000099');assert(data.account_user_id==='customer' && data.session_id==='session');return {id:data.id};} });
  const authorized = (body: unknown) => { const original=request(body); const headers=new Headers(original.headers);headers.set('authorization','Bearer customer-token');return new Request(original,{headers}); };
  assert((await handler(request({action:'account-proof'}))).status===401);
  const proof=await(await handler(authorized({action:'account-proof'}))).json();
  assert((await handler(authorized({action:'book',...selection,verification:proof.verification,name:'Forged',phone:'99999999'}))).status===200);
  active=false;
  assert((await handler(authorized({action:'book',...selection,verification:proof.verification}))).status===401);
  assert(writes===1);
});

Deno.test('guest proof requires valid contact details and binds them without a code', async () => {
  let received: Record<string,unknown> = {};
  const handler=make({booking:async (_action:string,data:Record<string,unknown>)=>{received=data;return {id:data.id};}});
  assert((await handler(request({action:'guest-proof',name:'X',countryCode:'+965',phone:'50000099'}))).status===400);
  assert((await handler(request({action:'guest-proof',name:'Guest Name',countryCode:'+965',phone:'123'}))).status===400);
  const proof=await (await handler(request({action:'guest-proof',name:'Guest Name',countryCode:'+965',phone:'50000099'}))).json();
  assert(typeof proof.verification==='string' && !('testCode' in proof));
  assert((await handler(request({action:'book',...selection,verification:proof.verification,name:'Forged',phone:'99999999'}))).status===200);
  assert(received.name==='Guest Name' && received.phone==='50000099');
});

Deno.test('guest receipt claims require a successful booking, signed receipt and matching live account', async () => {
  let phone = '50000099'; let active = true; let claims = 0; let claimedId = '';
  const handler = make({ customer: async (token: string) => active && token === 'live' ? { id: 'account', session_id: 'session', name: 'Customer', phone, countryCode: '+965' } : null,
    claim: async (data: Record<string, unknown>) => { claims++; claimedId = String(data.booking_id); assert(data.account_user_id === 'account' && data.session_id === 'session'); return { saved: true }; } });
  const authorized = (body: unknown) => { const r = request(body); const h = new Headers(r.headers); h.set('authorization', 'Bearer live'); return new Request(r, { headers: h }); };
  const proof = await (await handler(request({ action: 'guest-proof', name: 'Guest', phone, countryCode: '+965' }))).json();
  assert((await handler(authorized({ action: 'claim-booking', claimToken: proof.verification }))).status === 403);
  const receipt = await (await handler(request({ action: 'book', ...selection, verification: proof.verification }))).json();
  assert(typeof receipt.claimToken === 'string');
  assert((await handler(request({ action: 'claim-booking', claimToken: receipt.claimToken }))).status === 401);
  assert((await handler(authorized({ action: 'claim-booking', claimToken: receipt.claimToken + 'tampered' }))).status === 403);
  phone = '50000100';
  assert((await handler(authorized({ action: 'claim-booking', claimToken: receipt.claimToken }))).status === 403);
  assert(claims === 0);
  phone = '50000099';
  assert((await handler(authorized({ action: 'claim-booking', claimToken: receipt.claimToken, bookingId: selection.branchId }))).status === 200);
  assert(claims === 1 && claimedId === receipt.id);
  active = false;
  assert((await handler(authorized({ action: 'claim-booking', claimToken: receipt.claimToken }))).status === 401);
  active = true; const now = Date.now; Date.now = () => now() + 3600001;
  try { assert((await handler(authorized({ action: 'claim-booking', claimToken: receipt.claimToken }))).status === 403); } finally { Date.now = now; }
  assert(claims === 1);
});

Deno.test('hosted website requires Google proof while gated legacy native Test calls still work', async () => {
  const appUrl = 'https://app.example.test';
  const ref = 'abcdefghijklmnopqrst';
  const cloudAccessKey = 'test-gateway-secret-with-enough-characters';
  const details = { name: 'Guest Customer', phone: '50000099', countryCode: '+965' };
  const bookings: unknown[] = [];
  const handler = make({
    environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey,
    phone: { projectId: 'google-test', apiKey: 'public-key', appId: 'web', testPhones: ['+96550000099'] },
    startTestPhone: async (phone: string) => { assert(phone === '+96550000099'); return 'challenge'; },
    confirmPhone: async (session: string, code: string, phone: string) => session === 'challenge' && code === '123456' && phone === '+96550000099',
    booking: async (_: string, data: Record<string, unknown>) => { bookings.push(data.id); return { id: data.id }; },
  });
  const call = (body: unknown, web = true, gate = true) => handler(new Request(appUrl, {
    method: 'POST',
    headers: { Origin: appUrl, ...(gate ? { 'x-cloud-test-key': cloudAccessKey } : {}), ...(web ? { 'x-barber-test-web': '1' } : {}) },
    body: JSON.stringify(body),
  }));
  const config = await (await call({ action: 'phone-config' })).json();
  assert(config.phone.testPhones.length === 1 && !('apiKey' in config.phone));
  assert((await call({ action: 'phone-start', phone: '+96550000100' })).status === 400);
  assert((await call({ action: 'phone-start', phone: '+96550000099' }, true, false)).status === 403);
  assert((await call({ action: 'phone-start', phone: '+96550000099' }, false)).status === 404);
  const session = await (await call({ action: 'phone-start', phone: '+96550000099' })).json();
  assert(session.session === 'challenge');
  const legacy = await (await call({ action: 'guest-proof', ...details }, false)).json();
  assert(typeof legacy.verification === 'string');
  assert((await call({ action: 'guest-proof', ...details })).status === 428);
  assert((await call({ action: 'book', ...selection, verification: legacy.verification })).status === 428);
  const confirm = { action: 'phone-confirm', ...details, session: 'challenge', code: '123456' };
  assert((await call(confirm, true, false)).status === 403);
  assert((await call({ ...confirm, code: '654321' })).status === 400);
  assert((await call({ ...confirm, phone: '50000100' })).status === 400);
  for (let i = 0; i < 2; i++) {
    const proof = await (await call(confirm)).json();
    const result = await call({ action: 'book', ...selection, verification: proof.verification });
    assert(result.status === 200);
  }
  assert(bookings.length === 2 && bookings[0] === bookings[1]);
});

Deno.test('checkout persists only verified account numbers and rejects stale proofs', async () => {
  let phone = '';
  let verified = false;
  const handler = make({
    phone: { projectId: 'google-test', apiKey: 'public-key', appId: 'web' },
    customer: async () => ({ id: 'account', customerId: 'canonical', session_id: 'session', name: 'Account Customer', phone, countryCode: '+965' }),
    confirmPhone: async () => true,
    accountPhone: async (id: string, country: string, number: string, mark: boolean) => {
      assert(id === 'canonical' && country === '+965');
      if (mark) { phone = number; verified = true; }
      return verified && number === phone;
    },
  });
  const call = (body: unknown) => {
    const req = request(body);
    req.headers.set('Authorization', 'Bearer session');
    return handler(req);
  };
  assert((await call({ action: 'account-proof' })).status === 428);
  const confirm = { action: 'phone-confirm', phone: '50000099', countryCode: '+965', session: 'session-info', code: '123456' };
  assert((await call(confirm)).status === 200);
  const proof = await (await call({ action: 'account-proof' })).json();
  assert((await call({ action: 'book', ...selection, verification: proof.verification })).status === 200);
  phone = '50000100'; verified = false;
  assert((await call({ action: 'book', ...selection, verification: proof.verification })).status === 428);
  assert((await call(confirm)).status === 409);
  phone = '50000099';
  assert((await call({ action: 'account-proof' })).status === 428);
});

Deno.test('discovery validates ranges and pagination and derives identity from the live session', async () => {
  const identity = { id: '10000000-0000-4000-8000-000000000099', session_id: '20000000-0000-4000-8000-000000000099' };
  let received: Record<string,unknown> = {};
  const handler = make({ customer: async () => identity, discovery: async (_action: string, data: Record<string,unknown>) => { received=data; return {items:[]}; } });
  const input = {action:'discovery-search',mode:'time',date:'2026-11-09',rangeStart:'09:00',rangeEnd:'10:00',city:'Sharq'};
  assert((await handler(request(input))).status === 200);
  for (const patch of [{rangeEnd:'08:00'},{rangeStart:'25:00'},{query:'a'.repeat(121)},{cursor:[]},{barberId:'invalid'}]) {
    assert((await handler(request({...input,...patch}))).status === 400);
  }
  const req = request({...input,account_user_id:'forged',session_id:'forged'}); req.headers.set('Authorization','Bearer verified');
  const rejectedReq = req.clone();
  assert((await handler(req)).status === 200);
  assert(received.account_user_id === identity.id && received.session_id === identity.session_id);
  const invalid = make({customer:async()=>null, discovery:async()=>{throw Error('must not reach database');}});
  assert((await invalid(rejectedReq)).status === 401);
});

Deno.test('discovery accepts a paired multi-city filter only for search and retains legacy city requests', async () => {
  const calls: Record<string, unknown>[] = [];
  const handler = make({ discovery: async (_action: string, data: Record<string, unknown>) => {
    calls.push(data); return { items: [], nextCursor: null };
  } });
  const search = { action: 'discovery-search', mode: 'barber' };
  const cursor = { context: 'existing', rank: 1, name: 'bench', id: selection.barberId };
  assert((await handler(request({ ...search, city: 'Sharq', cursor }))).status === 200);
  assert(calls[0].city === 'Sharq' && !('cities' in calls[0]) && !('governorate_id' in calls[0]));
  assert((await handler(request({ ...search, cities: ['Mirqab', ' Sharq ', 'Sharq'], governorateId: 1, cursor }))).status === 200);
  assert(JSON.stringify(calls[1].cities) === JSON.stringify(['Mirqab', 'Sharq']));
  assert(calls[1].governorate_id === 1 && JSON.stringify(calls[1].cursor) === JSON.stringify(cursor));
  for (const invalid of [
    { cities: ['Sharq'] }, { governorateId: 1 }, { cities: [], governorateId: 1 },
    { cities: [1], governorateId: 1 }, { cities: [' '], governorateId: 1 },
    { cities: ['a'.repeat(121)], governorateId: 1 }, { cities: Array(65).fill('Sharq'), governorateId: 1 },
    { cities: ['Sharq'], governorateId: 0 }, { cities: ['Sharq'], governorateId: 1.5 },
    { cities: ['Sharq'], governorateId: '1' }, { cities: ['Sharq'], governorateId: 2147483648 },
    { cities: ['Sharq'], governorateId: 1, city: 'Mirqab' },
    { cities: ['Sharq'], governorateId: 1, action: 'discovery-filters' },
  ]) {
    assert((await handler(request({ ...search, ...invalid }))).status === 400);
  }
  assert(calls.length === 2);
});

Deno.test('package catalogue validates provider IDs and the optional date before querying', async () => {
  const calls: unknown[] = [];
  const handler = make({ packages: async (...args: unknown[]) => { calls.push(args); return [{ id: 'offer' }]; } });
  assert((await handler(request({ action: 'packages', branchId: 'bad', barberId: selection.barberId }))).status === 400);
  assert((await handler(request({ action: 'packages', ...selection, date: 'tomorrow' }))).status === 400);
  const response = await handler(request({ action: 'packages', ...selection }));
  assert(response.status === 200 && (await response.json()).packages[0].id === 'offer');
  assert(JSON.stringify(calls) === JSON.stringify([[selection.branchId, selection.barberId, selection.date]]));
});
Deno.test('package booking forwards a reviewed quote while database changes return a recoverable error', async () => {
  const offer = 'fa180000-0000-4000-8000-000000000601'; let received: Record<string, unknown> = {};
  const handler = make({ booking: async (_action: string, data: Record<string, unknown>) => { received = data; return { id: data.id }; } });
  const original = await verifiedRequest(handler); const body = await (original()).json();
  assert((await handler(request({ ...body, packageOfferId: offer }))).status === 400);
  assert((await handler(request({ ...body, packageOfferId: 'bad', packageQuote: { price: 10, duration: 90 } }))).status === 400);
  assert((await handler(request({ ...body, packageOfferId: offer, packageQuote: { price: 10, duration: 90 }, price: 1 }))).status === 200);
  assert(received.package_offer_id === offer && JSON.stringify(received.package_quote) === JSON.stringify({ price: 10, duration: 90 }) && !('price' in received));
  for (const code of ['PACKAGE_CHANGED', 'PACKAGE_DATE_UNAVAILABLE', 'PACKAGE_UNAVAILABLE', 'INVALID_PACKAGE_SELECTION']) {
    const response = await make({ booking: async () => { throw Error('P0001 ' + code); } })(request({ action: 'slots', ...selection, packageOfferId: offer }));
    assert(response.status === 409 && (await response.json()).error === code);
  }
});

Deno.test('public booking entries validate targets and whitelist catalog fields without accepting identity from body',async()=>{
 let data:Record<string,unknown>={};let action='';const h=make({discovery:async(a:string,d:Record<string,unknown>)=>{action=a;data=d;return {kind:'shop',city:'Sharq',branchId:selection.branchId};}});
 for(const body of [{kind:'invalid',targetId:selection.branchId},{kind:'shop',targetId:'bad'}])assert((await h(request({action:'discovery-entry',...body}))).status===400);
 const result=await h(request({action:'discovery-entry',kind:'shop',targetId:selection.branchId,account_user_id:'forged',email:'PRIVATE'}));
 assert(result.status===200&&action==='entry'&&data.branch_id===selection.branchId&&data.kind==='shop'&&!('email'in data)&&!('account_user_id'in data));
});

Deno.test('booking entry uses live signed-in identity and keeps stale-session/error responses generic',async()=>{
 const headers={Origin:'http://localhost:5173',Authorization:'Bearer existing-session'};
 const body={action:'discovery-entry',kind:'barber',targetId:selection.barberId,user_id:'forged',session_id:'forged'};
 const req=()=>new Request('http://localhost:5173',{method:'POST',headers,body:JSON.stringify(body)});
 let forwarded:Record<string,unknown>={};
 const valid=make({customer:async()=>({id:'canonical-account',session_id:'live-session',name:'Private',phone:'',countryCode:'+965'}),discovery:async(_a:string,d:Record<string,unknown>)=>{forwarded=d;return{kind:'barber',branchId:selection.branchId,barberId:selection.barberId,city:'Sharq'};}});
 assert((await valid(req())).status===200&&forwarded.account_user_id==='canonical-account'&&forwarded.session_id==='live-session');
 const stale=make({customer:async()=>null,discovery:async()=>{throw Error('Must not query');}});const rejected=await stale(req());assert(rejected.status===401&&(await rejected.json()).error==='VERIFICATION_REQUIRED');
 const race=make({customer:async()=>({id:'canonical-account',session_id:'live-session'}),discovery:async()=>{throw Error('AUTH_REQUIRED');}});const failed=await race(req());assert(failed.status===503&&(await failed.json()).error==='UNAVAILABLE');
});

Deno.test('subscription expiry is a stable recoverable booking error without internal details', async () => {
  const handler = make({ booking: async () => { throw Error('P0001 BILLING_BOOKING_UNAVAILABLE private access details'); } });
  const response = await handler(request({ action: 'slots', ...selection }));
  assert(response.status === 409);
  assert(JSON.stringify(await response.json()) === JSON.stringify({ error: 'BOOKING_UNAVAILABLE', reason: 'SHOP_ACCESS_REQUIRED' }));
});

Deno.test('hosted web still enforces shop payment policy when the sandbox adapter is unavailable', async () => {
  const appUrl = 'https://app.example.test';
  const ref = 'abcdefghijklmnopqrst';
  const cloudAccessKey = 'test-gateway-secret-with-enough-characters';
  const actions: string[] = [];
  const handler = make({
    environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co',
    cloudTestProjectRef: ref, cloudAccessKey, shopPaymentPolicy: true,
    booking: async (action: string, data: Record<string, unknown>) => {
      actions.push(action);
      if (action === 'book-at-shop') throw Error('P0001 SHOP_PAYMENT_CHANGED');
      if (action === 'shop-payment-slots') return { pay_at_shop: false, online_payment: true, wallet_payment: true };
      return { id: data.id, slots: [] };
    },
  });
  const call = (body: unknown, web = true) => handler(new Request(appUrl, {
    method: 'POST',
    headers: { Origin: appUrl, 'x-cloud-test-key': cloudAccessKey, ...(web ? { 'x-barber-test-web': '1' } : {}) },
    body: JSON.stringify(body),
  }));
  const quote = await (await call({ action: 'slots', ...selection })).json();
  assert(quote.pay_at_shop === false && quote.online_payment === false && quote.wallet_payment === false);
  const { verification } = await (await call({ action: 'guest-proof', name: 'Guest Customer', phone: '50000099', countryCode: '+965' })).json();
  const blocked = await call({ action: 'book', ...selection, verification });
  assert(blocked.status === 409 && (await blocked.json()).error === 'SHOP_PAYMENT_CHANGED');
  assert((await call({ action: 'slots', ...selection }, false)).status === 200);
  assert(actions.join(',') === 'shop-payment-slots,book-at-shop,slots');
});

Deno.test('native wallet opt-in uses the existing gate, preserves legacy checkout and binds checks to a real customer', async () => {
  const appUrl = 'https://app.example.test';
  const ref = 'abcdefghijklmnopqrst';
  const cloudAccessKey = 'test-gateway-secret-with-enough-characters';
  const customerId = '42cc5622-58de-4763-9cc4-99cb92954204';
  const sessionId = 'afe98dac-8228-4f94-8680-2835692d6a3b';
  const capability = '44ca29a4-b646-4836-a62c-367463ef4307';
  let checks = 0;
  let starts = 0;
  const handler = make({
    environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co',
    cloudTestProjectRef: ref, cloudAccessKey, shopPaymentPolicy: true, checkoutPolicy: () => Promise.resolve('email_only'),
    customer: (token: string) => Promise.resolve(token === 'owner'
      ? { id:customerId,session_id:sessionId,name:'Test Customer',phone:'',countryCode:'+965',email:'customer@example.test' } : null),
    paymentPilot: {
      slots: () => Promise.resolve({ slots: [], pay_at_shop: false }),
      start: (_data: unknown,_id: string,_fils: number,native: boolean) => {
        assert(native === true);
        starts++;
        return Promise.resolve({ state: 'pending' });
      },
      check: (_uuid: string, identity: Record<string, unknown>) => {
        assert(identity.account_user_id === customerId && identity.session_id === sessionId);
        checks++;
        return Promise.resolve({state:'pending',accountSaved:true});
      },
    },
  });
  const call = (body: unknown, marker = true, gate = true, token?: string) => handler(new Request(appUrl, {
    method:'POST', headers:{Origin:appUrl,...(gate?{'x-cloud-test-key':cloudAccessKey}:{}),
      ...(marker?{'x-barber-native-wallet':'1'}:{}),...(token?{Authorization:'Bearer '+token}:{})},
    body: JSON.stringify(body),
  }));
  assert((await call({action:'slots',...selection},true,false)).status === 403);
  assert((await (await call({action:'slots',...selection})).json()).pay_at_shop === false);
  assert((await (await call({action:'slots',...selection},false)).json()).pay_at_shop === undefined);
  assert((await call({action:'online-check',capability},false,true,'owner')).status === 404);
  assert((await call({action:'online-check',capability})).status === 401);
  assert((await call({action:'online-check',capability},true,true,'owner')).status === 200);
  assert(checks === 1);
  const {verification: guest} = await (await call({action:'guest-proof',name:'Guest Customer',email:'guest@example.test',contactMode:'email'})).json();
  assert((await call({action:'online-start',...selection,capability,walletFils:0,verification:guest})).status === 401);
  const {verification} = await (await call({action:'account-proof'},true,true,'owner')).json();
  assert((await call({action:'online-start',...selection,capability,walletFils:0,verification},true,true,'owner')).status === 200);
  assert(starts === 1);
});

Deno.test('website provider selection does not replace the native or legacy payment adapter', async () => {
  const appUrl='https://app.example.test'; const ref='abcdefghijklmnopqrst'; const gate='test-gateway-secret-with-enough-characters';
  const handler=make({environment:'cloud-test',appUrl,publicUrl:'https://'+ref+'.supabase.co',cloudTestProjectRef:ref,cloudAccessKey:gate,shopPaymentPolicy:true,
    paymentPilot:{slots:async()=>({provider:'original-native'}),start:async()=>null,check:async()=>null},
    websitePaymentPilot:{slots:async()=>({provider:'website-router'}),start:async()=>null,check:async()=>null}});
  const call=(markers:Record<string,string>)=>handler(new Request(appUrl,{method:'POST',headers:{Origin:appUrl,'x-cloud-test-key':gate,...markers},body:JSON.stringify({action:'slots',...selection})}));
  assert((await(await call({'x-barber-test-web':'1'})).json()).provider==='website-router');
  assert((await(await call({'x-barber-native-wallet':'1'})).json()).provider==='original-native');
  assert((await(await call({})).json()).provider===undefined);
});

Deno.test('the Test website never falls back to the legacy native payment adapter', async () => {
  const appUrl='https://app.example.test'; const ref='abcdefghijklmnopqrst'; const gate='test-gateway-secret-with-enough-characters';
  const handler=make({environment:'cloud-test',appUrl,publicUrl:'https://'+ref+'.supabase.co',cloudTestProjectRef:ref,cloudAccessKey:gate,shopPaymentPolicy:true,
    paymentPilot:{slots:async()=>({provider:'original-native'}),start:async()=>null,check:async()=>null}});
  const response=await handler(new Request(appUrl,{method:'POST',headers:{Origin:appUrl,'x-cloud-test-key':gate,'x-barber-test-web':'1'},body:JSON.stringify({action:'slots',...selection})}));
  assert((await response.json()).provider!=='original-native');
});

Deno.test('Live ignores the Test website marker: no online payment action exists and pay-at-shop booking is unchanged', async () => {
  const appUrl = 'https://shop.example.test';
  const actions: string[] = [];
  const handler = make({ environment: 'production', productionEnabled: true, appUrl, publicUrl: 'https://auth.example.test',
    booking: async (action: string, data: Record<string, unknown>) => { actions.push(action); return { id: data.id, price: 5 }; } });
  const call = (body: unknown) => handler(new Request(appUrl, { method: 'POST',
    headers: { Origin: appUrl, 'x-barber-test-web': '1', 'x-barber-native-wallet': '1' }, body: JSON.stringify(body) }));
  for (const action of ['online-start', 'online-check', 'online-request-approval', 'online-approval-checkout', 'online-payment-methods']) {
    const response = await call({ action, ...selection, capability: '22222222-2222-4222-8222-222222222222', bookingId: selection.branchId, walletFils: 0 });
    assert(response.status === 404, action);
  }
  const slots = await (await call({ action: 'slots', ...selection })).json();
  assert(slots.online_payment === undefined && slots.wallet_payment === undefined);
  assert(JSON.stringify(actions) === JSON.stringify(['slots']));
});

Deno.test('a paused Test payment is a clear conflict, not an outage', async () => {
  const appUrl = 'https://app.example.test'; const ref = 'abcdefghijklmnopqrst'; const gate = 'test-gateway-secret-with-enough-characters';
  let starts = 0;
  const handler = make({ environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey: gate,
    shopPaymentPolicy: true,
    websitePaymentPilot: { slots: async () => ({}), check: async () => null,
      start: async () => { starts++; throw Error('PAYMENTS_PAUSED'); } } });
  const call = (body: unknown) => handler(new Request(appUrl, { method: 'POST',
    headers: { Origin: appUrl, 'x-cloud-test-key': gate, 'x-barber-test-web': '1' }, body: JSON.stringify(body) }));
  const { verification } = await (await call({ action: 'guest-proof', name: 'Guest Customer', phone: '50000099', countryCode: '+965' })).json();
  const response = await call({ action: 'online-start', ...selection, capability: '22222222-2222-4222-8222-222222222222', verification });
  assert(starts === 1);
  assert(response.status === 409);
  assert(JSON.stringify(await response.json()) === JSON.stringify({ error: 'PAYMENTS_PAUSED' }));
});

Deno.test('during a pause an online-only shop says payment is paused; the check hides the checkout link', async () => {
  const appUrl = 'https://app.example.test'; const ref = 'abcdefghijklmnopqrst'; const gate = 'test-gateway-secret-with-enough-characters';
  const handler = make({ environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey: gate,
    shopPaymentPolicy: true,
    booking: async (action: string) => { if (action === 'book-at-shop') throw Error('P0001 SHOP_PAYMENT_CHANGED'); return {}; },
    websitePaymentPilot: { paused: true, slots: async () => ({ pay_at_shop: false, online_payment: false, payments_paused: true }),
      start: async () => { throw Error('PAYMENTS_PAUSED'); }, check: async () => ({ id: 'a', state: 'pending', accountSaved: false }) } });
  const call = (body: unknown) => handler(new Request(appUrl, { method: 'POST',
    headers: { Origin: appUrl, 'x-cloud-test-key': gate, 'x-barber-test-web': '1' }, body: JSON.stringify(body) }));
  const { verification } = await (await call({ action: 'guest-proof', name: 'Guest Customer', phone: '50000099', countryCode: '+965' })).json();
  const booked = await call({ action: 'book', ...selection, verification });
  assert(booked.status === 409);
  assert(JSON.stringify(await booked.json()) === JSON.stringify({ error: 'PAYMENTS_PAUSED' }));
  const checked = await (await call({ action: 'online-check', capability: '22222222-2222-4222-8222-222222222222' })).json();
  assert(checked.paymentsPaused === true && checked.attempt.state === 'pending' && checked.attempt.checkoutUrl === undefined);
});

Deno.test('without a pause an online-only shop keeps its own message', async () => {
  const appUrl = 'https://app.example.test'; const ref = 'abcdefghijklmnopqrst'; const gate = 'test-gateway-secret-with-enough-characters';
  const handler = make({ environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey: gate,
    shopPaymentPolicy: true,
    booking: async (action: string) => { if (action === 'book-at-shop') throw Error('P0001 SHOP_PAYMENT_CHANGED'); return {}; },
    websitePaymentPilot: { paused: false, slots: async () => ({}), start: async () => null, check: async () => null } });
  const call = (body: unknown) => handler(new Request(appUrl, { method: 'POST',
    headers: { Origin: appUrl, 'x-cloud-test-key': gate, 'x-barber-test-web': '1' }, body: JSON.stringify(body) }));
  const { verification } = await (await call({ action: 'guest-proof', name: 'Guest Customer', phone: '50000099', countryCode: '+965' })).json();
  const booked = await call({ action: 'book', ...selection, verification });
  assert(JSON.stringify(await booked.json()) === JSON.stringify({ error: 'SHOP_PAYMENT_CHANGED' }));
});

Deno.test('the website lists enabled methods and passes a valid pick; native and malformed picks never reach MyFatoorah', async () => {
  const appUrl = 'https://app.example.test'; const ref = 'abcdefghijklmnopqrst'; const gate = 'test-gateway-secret-with-enough-characters';
  const picks: unknown[] = []; const approvals: unknown[] = [];
  const pilot = { slots: async () => ({}), check: async () => null, methods: async () => ['KNET', 'CARD'] as any,
    start: async (_d: unknown, _c: string, _w?: number, _n?: boolean, choice?: unknown) => { picks.push(choice); return { id: 'a', state: 'pending' }; },
    approvalCheckout: async (..._args: unknown[]) => { approvals.push(_args[6]); return { id: 'a', state: 'pending' }; } };
  const handler = make({ environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey: gate,
    shopPaymentPolicy: true, websitePaymentPilot: pilot, paymentPilot: { ...pilot, methods: undefined },
    customer: async () => ({ id: '33333333-3333-4333-8333-333333333333', session_id: '44444444-4444-4444-8444-444444444444' }) } as any);
  const call = (body: unknown, web = true) => handler(new Request(appUrl, { method: 'POST',
    headers: { Origin: appUrl, 'x-cloud-test-key': gate, ...(web ? { 'x-barber-test-web': '1' } : {}), Authorization: 'Bearer customer' },
    body: JSON.stringify(body) }));
  strict.deepEqual(await (await call({ action: 'online-payment-methods' })).json(), { methods: ['KNET', 'CARD'] });
  strict.equal((await call({ action: 'online-payment-methods' }, false)).status, 404);
  const { verification } = await (await call({ action: 'guest-proof', name: 'Guest Customer', phone: '50000099', countryCode: '+965' })).json();
  const capability = '22222222-2222-4222-8222-222222222222';
  strict.equal((await call({ action: 'online-start', ...selection, capability, verification, paymentMethod: 'CARD' })).status, 200);
  strict.equal((await call({ action: 'online-start', ...selection, capability, verification })).status, 200);
  for (const bad of ['AMEX', 'knet', 7, ['KNET']]) {
    const response = await call({ action: 'online-start', ...selection, capability, verification, paymentMethod: bad });
    strict.equal(response.status, 400);
    strict.deepEqual(await response.json(), { error: 'PAYMENT_METHOD_INVALID' });
  }
  strict.deepEqual(picks, ['CARD', null]);
  const approval = await call({ action: 'online-approval-checkout', bookingId: capability, capability, walletFils: 0, paymentMethod: 'KNET' });
  strict.equal(approval.status, 200);
  strict.deepEqual(approvals, ['KNET']);
});

Deno.test('group booking needs a live signed-in account and derives stable per-person booking IDs', async () => {
  let active = true; const calls: { action: string; data: Record<string, unknown> }[] = [];
  const handler = make({ customer: async (token: string) => active && token === 'customer-token' ? { id: 'customer', session_id: 'session', name: 'Account Name', phone: '50000099', countryCode: '+965' } : null,
    groupBooking: async (action: string, data: Record<string, unknown>) => { calls.push({ action, data }); return action === 'slots' ? { slots: ['10:00'] } : { group_id: 'g', bookings: [] }; } });
  const authorized = (body: unknown) => { const original = request(body); const headers = new Headers(original.headers); headers.set('authorization', 'Bearer customer-token'); return new Request(original, { headers }); };
  const people = [{ serviceIds: [selection.serviceIds[0]], name: null }, { serviceIds: [selection.serviceIds[0]], name: 'Ali', expectedPrice: '5', expectedDuration: '30' }];
  const group = { branchId: selection.branchId, barberId: selection.barberId, date: selection.date, people };
  assert((await handler(request({ action: 'group-slots', ...group }))).status === 200);
  assert(JSON.stringify(calls[0].data.people) === JSON.stringify([{ service_ids: people[0].serviceIds }, { service_ids: people[1].serviceIds }]));
  // A guest proof cannot book a group.
  const guest = await (await handler(request({ action: 'guest-proof', name: 'Guest Name', countryCode: '+965', phone: '50000099' }))).json();
  assert((await handler(request({ action: 'group-book', ...group, time: '10:00', verification: guest.verification }))).status === 401);
  const proof = await (await handler(authorized({ action: 'account-proof' }))).json();
  assert((await handler(authorized({ action: 'group-book', ...group, time: '10:00', verification: proof.verification, name: 'Forged', phone: '99999999' }))).status === 200);
  assert((await handler(authorized({ action: 'group-book', ...group, time: '10:00', verification: proof.verification }))).status === 200);
  const [first, retry] = calls.filter(call => call.action === 'book').map(call => call.data);
  assert(first.name === 'Account Name' && first.phone === '50000099' && first.account_user_id === 'customer' && first.session_id === 'session');
  const ids = (first.people as Record<string, unknown>[]).map(person => person.id);
  assert(ids.length === 2 && new Set(ids).size === 2 && ids.every(id => /^[0-9a-f-]{36}$/.test(String(id))));
  assert(JSON.stringify((retry.people as Record<string, unknown>[]).map(person => person.id)) === JSON.stringify(ids), 'a retry reuses the same booking IDs');
  const [me, ali] = first.people as Record<string, unknown>[];
  assert(me.person_name === null && ali.person_name === 'Ali' && ali.expected_price === '5' && !('expected_price' in me));
  active = false;
  assert((await handler(authorized({ action: 'group-book', ...group, time: '10:00', verification: proof.verification }))).status === 401);
});

Deno.test('group booking rejects malformed people and maps group errors', async () => {
  const handler = make({ groupBooking: async () => { throw Error('P0001 GROUP_TOO_LARGE'); } });
  const one = { serviceIds: [selection.serviceIds[0]] };
  const group = { branchId: selection.branchId, barberId: selection.barberId, date: selection.date };
  for (const people of [[one], [one, { serviceIds: [] }], [one, { serviceIds: ['bad'] }], [one, { serviceIds: [selection.serviceIds[0], selection.serviceIds[0]] }],
    [one, { ...one, name: 7 }], [one, { ...one, name: 'x'.repeat(201) }], Array(11).fill(one), 'two']) {
    assert((await handler(request({ action: 'group-slots', ...group, people }))).status === 400);
  }
  const response = await handler(request({ action: 'group-slots', ...group, people: [one, one] }));
  assert(response.status === 400 && (await response.json()).error === 'GROUP_TOO_LARGE');
  assert((await make()(request({ action: 'group-slots', ...group, people: [one, one] }))).status === 404, 'missing dependency stays unavailable');
});

Deno.test('a group retry after a lost reply recovers the stored group though the shop turned online-only; a new group is refused', async () => {
  const appUrl = 'https://app.example.test'; const ref = 'abcdefghijklmnopqrst'; const cloudAccessKey = 'test-gateway-secret-with-enough-characters';
  // Mirrors customer_group_booking: a stored group is returned first, then the
  // current shop payment method is checked for a new group only.
  let method = 'at_shop'; const stored = new Map<string, Record<string, unknown>>(); const singleActions: string[] = [];
  const groupBooking = async (action: string, data: Record<string, unknown>) => {
    const people = data.people as Record<string, unknown>[];
    const ids = people.map(person => String(person.id ?? ''));
    if (action === 'book' && ids.every(id => stored.has(id))) return { group_id: ids[0], bookings: ids.map(id => stored.get(id)) };
    if (method === 'online') throw Error('P0001 GROUP_PAY_AT_SHOP_ONLY');
    if (action === 'slots') return { slots: ['10:00'] };
    ids.forEach((id, index) => stored.set(id, { id, person_name: people[index].person_name }));
    return { group_id: ids[0], bookings: ids.map(id => stored.get(id)) };
  };
  const handler = make({ environment: 'cloud-test', appUrl, publicUrl: 'https://' + ref + '.supabase.co', cloudTestProjectRef: ref, cloudAccessKey, shopPaymentPolicy: true,
    customer: async (token: string) => token === 'customer-token' ? { id: 'customer', session_id: 'session', name: 'Account Name', phone: '50000099', countryCode: '+965' } : null,
    booking: async (action: string) => { singleActions.push(action); return { pay_at_shop: method !== 'online', slots: [] }; }, groupBooking });
  const call = (body: unknown, web = true) => handler(new Request(appUrl, { method: 'POST', body: JSON.stringify(body),
    headers: { Origin: appUrl, 'x-cloud-test-key': cloudAccessKey, authorization: 'Bearer customer-token', ...(web ? { 'x-barber-test-web': '1' } : {}) } }));
  const people = [{ serviceIds: selection.serviceIds, name: null }, { serviceIds: selection.serviceIds, name: 'Ali' }];
  const group = { action: 'group-book', branchId: selection.branchId, barberId: selection.barberId, date: selection.date, time: '10:00', people };
  const proof = await (await call({ action: 'account-proof' })).json();
  const first = await call({ ...group, verification: proof.verification });
  assert(first.status === 200, 'first confirmation is stored');
  const original = await first.json();
  assert(stored.size === 2);
  // The reply above is lost; the shop then switches to online payment only.
  method = 'online';
  const retry = await call({ ...group, verification: proof.verification });
  assert(retry.status === 200, 'the identical signed retry recovers the stored group');
  strict.deepEqual(await retry.json(), original);
  assert(stored.size === 2, 'recovery books nobody new');
  // A fresh checkout under the same policy is refused, from the website and
  // from a client that sends no payment capability marker.
  for (const web of [true, false]) {
    const fresh = await (await call({ action: 'account-proof' }, web)).json();
    const refused = await call({ ...group, verification: fresh.verification }, web);
    assert(refused.status === 409 && (await refused.json()).error === 'GROUP_PAY_AT_SHOP_ONLY');
    const slots = await call({ action: 'group-slots', branchId: selection.branchId, barberId: selection.barberId, date: selection.date, people }, web);
    assert(slots.status === 409 && (await slots.json()).error === 'GROUP_PAY_AT_SHOP_ONLY');
  }
  assert(stored.size === 2, 'a refused group books nobody');
  assert(!singleActions.includes('shop-payment-slots'), 'no gateway payment check runs before recovery');
});
