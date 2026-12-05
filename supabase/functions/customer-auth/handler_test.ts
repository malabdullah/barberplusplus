import {createCustomerAuthHandler} from './handler.ts';
const assert=(v:unknown,m='Assertion failed')=>{if(!v)throw Error(m);};
const make=(overrides={})=>createCustomerAuthHandler({environment:'test',appUrl:'http://localhost:5173',publicUrl:'http://127.0.0.1:55321',secret:'test-signing-secret-with-more-than-thirty-two-characters',rpc:async()=>null,createUser:async()=> 'account',deleteUser:async()=>{},signIn:async()=>({session:{access_token:'token'},identity:{user_id:'account',session_id:'session'}}),identity:async()=>null,resetPassword:async()=>{},...overrides});
const req=(body:unknown,origin='http://localhost:5173',token='')=>new Request('http://127.0.0.1:55321/functions/v1/customer-auth',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
const details={name:'Customer Name',countryCode:'+965',phone:'5000-0099'};
const password='Short12!';
Deno.test('only signup response v2 exposes a minimal duplicate conflict; legacy stays generic',async()=>{
 let attempts=0;
 const handler=make({rpc:async()=>true,emailSignup:async()=>{attempts++;return 'exists' as const;},emailLink:async()=>{}});
 const body={action:'email-signup',name:'Synthetic Customer',email:'synthetic@example.test',password};
 const conflict=await handler(req({...body,signupResponseVersion:2}));
 assert(conflict.status===409);assert(JSON.stringify(await conflict.json())==='{"error":"SIGNUP_EMAIL_EXISTS"}');
 const legacy=await handler(req(body));assert(legacy.status===200);assert(JSON.stringify(await legacy.json())==='{"success":true}');
 for(const signupResponseVersion of ['2',true,null,1,3])assert((await handler(req({...body,signupResponseVersion}))).status===400);
 for(const action of ['email-resend','email-recovery'])assert((await handler(req({...body,action,signupResponseVersion:2}))).status===200);
 assert(attempts===2);
});
Deno.test('signup validation and both rate limits precede v2 account checks',async()=>{
 let attempts=0;const limits:Record<string,unknown>[]=[];
 const body={action:'email-signup',signupResponseVersion:2,name:'Synthetic Customer',email:'synthetic@example.test',password};
 const handler=make({rpc:async(_action:string,data:Record<string,unknown>)=>{limits.push(data);return true;},emailSignup:async()=>{attempts++;return 'exists' as const;}});
 assert((await handler(req({...body,email:'bad-email'}))).status===400);
 assert((await handler(req({...body,name:'x'}))).status===400);
 assert((await handler(req({...body,password:'weak'}))).status===400);
 assert(attempts===0);
 assert((await handler(req(body))).status===409);assert(attempts===1);
 assert(limits.slice(-3).map(x=>x.max).join(',')==='100,5,100');
 for(const deniedCall of [1,2,3]){
  let count=0;
  const limited=make({rpc:async()=>++count!==deniedCall,emailSignup:async()=>{throw Error('Unexpected account check');}});
  assert((await limited(req(body))).status===429);
 }
});
Deno.test('v2 global signup budget cannot be changed by supplied emails or IP headers',async()=>{
 const calls:Record<string,unknown>[]=[];let attempts=0;
 const handler=make({rpc:async(_action:string,data:Record<string,unknown>)=>{calls.push(data);return calls.length!==6;},emailSignup:async()=>{attempts++;return 'exists' as const;}});
 const body={action:'email-signup',signupResponseVersion:2,name:'Synthetic Customer',password};
 for(const [index,ip] of ['198.51.100.1','203.0.113.2'].entries()){
  const request=req({...body,email:`synthetic-${index}@example.test`});
  request.headers.set('x-real-ip',ip);request.headers.set('x-forwarded-for',ip);
  const response=await handler(request);assert(response.status===(index===0?409:429));
 }
 assert(attempts===1);assert(calls.length===6);
 assert(calls[2].key===calls[5].key && calls[2].max===100);
 assert(calls[0].key!==calls[3].key && calls[1].key!==calls[4].key);
});
Deno.test('v2 shared limiter fails closed without applying to legacy signup, resend or recovery',async()=>{
 const body={action:'email-signup',signupResponseVersion:2,name:'Synthetic Customer',email:'synthetic@example.test',password};
 let calls=0;let signup=0;
 const failed=make({rpc:async()=>{if(++calls===3)throw Error('Unexpected limiter failure');return true;},emailSignup:async()=>{signup++;}});
 const response=await failed(req(body));assert(response.status===503);assert((await response.json()).error==='UNAVAILABLE');assert(signup===0);
 for(const action of ['email-signup','email-resend','email-recovery']){
  let limits=0;
  const legacy=make({rpc:async()=>{limits++;return true;},emailSignup:async()=>{},emailLink:async()=>{}});
  assert((await legacy(req({...body,action,signupResponseVersion:action==='email-signup'?undefined:2}))).status===200);
  assert(limits===2);
 }
});
Deno.test('new/unconfirmed v2 signups succeed and unrelated failures never look like duplicates',async()=>{
 const body={action:'email-signup',signupResponseVersion:2,name:'Synthetic Customer',email:'synthetic@example.test',password};
 assert((await make({rpc:async()=>true,emailSignup:async()=>{}})(req(body))).status===200);
 for(const signupResponseVersion of [undefined,2]){
  const failure=await make({rpc:async()=>true,emailSignup:async()=>{throw Error('UNAVAILABLE');}})(req({...body,signupResponseVersion}));
  assert(failure.status===503);assert((await failure.json()).error==='UNAVAILABLE');
 }
});
Deno.test('HTTPS signup and resend routing require a valid iOS-only capability and preserve legacy requests',async()=>{
 const calls:unknown[][]=[];
 const app='https://www.barberplusplus.com';
 const handler=make({environment:'production',appUrl:app,publicUrl:'https://api.example.test',productionEnabled:true,rpc:async()=>true,emailSignup:async(...args:unknown[])=>{calls.push(args);},emailLink:async(...args:unknown[])=>{calls.push(args);}});
 const state='af220000-0000-4000-8000-000000000003';
 const body={action:'email-signup',client:'ios',nativeState:state,name:'Synthetic Customer',email:'synthetic@example.test',password};
 for(const action of ['email-signup','email-resend']) {
  assert((await handler(req({...body,action,nativeReturn:'https'},app))).status===200);
  assert(calls.at(-1)?.at(-1)===`native-https:${state}`);
  assert((await handler(req({...body,action},app))).status===200);assert(calls.at(-1)?.at(-1)===`native:${state}`);
 }
 for(const data of [{...body,nativeReturn:null},{...body,nativeReturn:'custom'},{...body,nativeReturn:'https',client:'android'},{...body,nativeReturn:'https',client:'web'},{...body,nativeReturn:'https',action:'email-recovery'},{...body,nativeReturn:'https',nativeState:'bad'}])assert((await handler(req(data,app))).status===400);
 assert(calls.length===4);
});
Deno.test('duplicate contact numbers return a stable conflict without exposing their owner',async()=>{
 const handler=make({identity:async()=>({user_id:'account',session_id:'session'}),rpc:async(action:string)=>{if(action==='update-profile')throw Error('23505 PHONE_IN_USE');if(action==='profile')return{email:'test@example.test'};return true;}});
 const response=await handler(req({action:'update-profile',...details,email:'test@example.test'},'http://localhost:5173','token'));
 assert(response.status===409);assert(JSON.stringify(await response.json())===JSON.stringify({error:'PHONE_IN_USE'}));
});
Deno.test('profile updates cannot change the verified account email',async()=>{
 let writes=0;
 const handler=make({identity:async()=>({user_id:'account',session_id:'session'}),rpc:async(action:string)=>{if(action==='profile')return{email:'current@example.test'};if(action==='update-profile')writes++;return true;}});
 const response=await handler(req({action:'update-profile',...details,email:'different@example.test'},'http://localhost:5173','token'));
 assert(response.status===403);assert((await response.json()).error==='EMAIL_ADMIN_ONLY');assert(writes===0);
});
function fixture(overrides={}){
 let saved:Record<string,unknown>={};let used=false;const events:string[]=[];let created:Record<string,unknown>={};
 const handler=make({rpc:async(action:string,data:Record<string,unknown>)=>{
   events.push(action);
   if(action==='limit')return true;
   if(action==='issue'){saved=data;used=false;return{id:data.id};}
   if(action==='consume') {if(used || saved.code_hash!==data.code_hash || saved.purpose!==data.purpose)return null;used=true;return {...saved.payload as object,user_id:'account',guard_id:saved.id};}
   if(action==='profile')return {id:data.user_id,name:'Customer Name'};
   return {success:true};
 },createUser:async(data:Record<string,unknown>)=>{created=data;events.push('create-user');return 'account';},resetPassword:async()=>{events.push('password-updated');},...overrides});
 return{handler,events,get saved(){return saved;},get created(){return created;}};
}
Deno.test('customer accounts are restricted to local Test and approved origins',async()=>{
 for(const config of [{environment:'production'},{publicUrl:'https://remote.example'},{appUrl:''},{secret:''}])assert((await make(config)(req({action:'profile'}))).status===404);
 assert((await make()(req({action:'profile'},'https://untrusted.example'))).status===403);
 assert((await make()(req({action:'profile',padding:'x'.repeat(9000)}))).status===413);
});
Deno.test('production customer email access uses the approved HTTPS origin and never exposes Test code endpoints',async()=>{
 const options={environment:'production',productionEnabled:true,appUrl:'https://shop.example.test',publicUrl:'https://auth.example.test'};
 const handler=make(options);
 assert((await handler(req({action:'profile'},'https://shop.example.test'))).status===401);
 assert((await handler(req({action:'profile'},'https://other.example.test'))).status===403);
 for(const action of ['signup-code','recovery-code','signup','reset-password','login','social-code','social-complete']) {
  const response=await handler(req({action,...details},'https://shop.example.test'));
  assert(response.status===404);
  assert(!(await response.text()).includes('testCode'));
 }
});
Deno.test('signup accepts omitted email, binds verified details and never stores passwords in a challenge',async()=>{
 const f=fixture();const challenge=await(await f.handler(req({action:'signup-code',...details,email:'ignored@example.test',password,role:'admin'}))).json();
 assert(f.saved.purpose==='signup');assert((f.saved.payload as Record<string,unknown>).email==='');assert(!JSON.stringify(f.saved).includes(password));
 const result=await f.handler(req({action:'signup',challenge:challenge.challenge,code:challenge.testCode,password,name:'Forged',role:'admin'}));
 assert(result.status===200);assert(f.created.name==='Customer Name' && f.created.phone==='50000099');assert(!('role'in f.created));
 assert((await f.handler(req({action:'signup',challenge:challenge.challenge,code:challenge.testCode,password}))).status===400);
});
Deno.test('invalid code and weak password never create an account',async()=>{
 const f=fixture();const challenge=await(await f.handler(req({action:'signup-code',...details}))).json();
 assert((await f.handler(req({action:'signup',challenge:challenge.challenge,code:'000000',password}))).status===400);
 assert((await f.handler(req({action:'signup',challenge:challenge.challenge,code:challenge.testCode,password:'weak'}))).status===400);
 assert(!f.events.includes('create-user'));
});
Deno.test('recovery verifies its own purpose and revokes sessions after updating the password',async()=>{
 const f=fixture();const challenge=await(await f.handler(req({action:'recovery-code',...details}))).json();
 assert((await f.handler(req({action:'signup',challenge:challenge.challenge,code:challenge.testCode,password}))).status===400);
 assert((await f.handler(req({action:'reset-password',challenge:challenge.challenge,code:challenge.testCode,password}))).status===200);
 assert(f.events.indexOf('password-updated')<f.events.indexOf('finish-reset'));
});
Deno.test('uncertain password failures retain the recovery guard',async()=>{
 const f=fixture({resetPassword:async()=>{throw Error('uncertain update');}});const challenge=await(await f.handler(req({action:'recovery-code',...details}))).json();
 assert((await f.handler(req({action:'reset-password',challenge:challenge.challenge,code:challenge.testCode,password}))).status===503);
 assert(!f.events.includes('finish-reset'));
});
Deno.test('rate limits and invalid credentials fail without exposing accounts',async()=>{
 let attempts=0;
 const limited=make({rpc:async()=>false,signIn:async()=>{attempts++;return null;}});
 assert((await limited(req({action:'login',...details,password}))).status===429 && attempts===0);
 const f=fixture({signIn:async()=>null});assert((await f.handler(req({action:'login',...details,password}))).status===401);
});
Deno.test('profile ownership comes from verified identity, never request parameters',async()=>{
 const calls:Record<string,unknown>[]=[];
 const handler=make({identity:async()=>({user_id:'verified-customer',session_id:'verified-session'}),rpc:async(_action:string,data:Record<string,unknown>)=>{calls.push(data);return{};}});
 assert((await handler(req({action:'update-profile',name:'Updated Name',email:'',user_id:'victim',phone:'50000099',countryCode:'+965'},undefined,'token'))).status===200);
 assert(calls.every(data=>data.user_id==='verified-customer'&&data.session_id==='verified-session'));
 assert(calls[1].phone==='50000099' && calls[1].country_code==='+965');
 assert((await make()(req({action:'profile',user_id:'victim'}))).status===401);
});
Deno.test('failed linking removes only the newly created auth identity',async()=>{
 const deleted:string[]=[];const f=fixture({rpc:async(action:string,data:Record<string,unknown>)=>{
   if(action==='limit')return true;
   if(action==='issue')return {};
   if(action==='consume')return {...details,phone:'50000099',country_code:'+965',phone_e164:'+96550000099'};
   if(action==='link')throw Error('link failed');return data;
 },deleteUser:async(id:string)=>{deleted.push(id);}});
 assert((await f.handler(req({action:'signup',challenge:crypto.randomUUID(),code:'123456',password}))).status===503);
 assert(deleted.length===1&&deleted[0]==='account');
});

Deno.test('social status requires provider identity and phone linking is disabled',async()=>{
 assert((await make()(req({action:'social-status'}))).status===401);
 for(const action of ['social-code','social-complete'])assert((await make()(req({action,...details}))).status===404);
});
Deno.test('email signup uses a trusted gateway, validates details, and does not expose account existence',async()=>{
 const calls:unknown[][]=[];const f=fixture({emailSignup:async(...args:unknown[])=>{calls.push(args);}});
 assert((await f.handler(req({action:'email-signup',name:'Customer Name',email:' Test@Example.test ',password,role:'admin',returnTo:'/book'}))).status===200);
 assert(JSON.stringify(calls[0])===JSON.stringify(['Customer Name','test@example.test','book']));
 assert((await f.handler(req({action:'email-signup',name:'Customer Name',email:'bad<@example.test',password}))).status===400);
 assert((await f.handler(req({action:'email-signup',name:'Customer Name',email:'test@example.test',password:'Abc12!x'}))).status===400);
});
Deno.test('email login and recovery enforce rate limits and authenticated identity',async()=>{
 const f=fixture({emailSignIn:async()=>null,emailLink:async()=>{},identity:async()=>null});
 assert((await f.handler(req({action:'email-login',email:'test@example.test',password}))).status===401);
 assert((await f.handler(req({action:'email-recovery',email:'test@example.test'}))).status===200);
 const rejected=await f.handler(req({action:'email-reset',password}));
 assert(rejected.status===400&&(await rejected.json()).error==='PASSWORD_PROOF_REQUIRED');
 const limited=make({rpc:async()=>false,emailLink:async()=>{throw Error('must not run');}});
 assert((await limited(req({action:'email-recovery',email:'test@example.test'}))).status===429);
});
Deno.test('customer passwords shorter than eight characters are rejected for signup and recovery',async()=>{
 for(const action of ['signup','reset-password'])assert((await make()(req({action,challenge:crypto.randomUUID(),code:'123456',password:'Abc12!x'}))).status===400);
});
Deno.test('favourites require verified customer identity and ignore supplied owner/session IDs',async()=>{
 const targetId='aa021100-0000-4000-8000-000000000001';
 for(const action of ['favourites-list','favourites-save','favourites-remove'])assert((await make()(req({action,kind:'shop',targetId}))).status===401);
 const calls:{action:string;data:Record<string,unknown>}[]=[];
 const handler=make({identity:async()=>({user_id:'verified-customer',session_id:'live-session'}),rpc:async(action:string,data:Record<string,unknown>)=>{calls.push({action,data});return[];}});
 for(const action of ['favourites-list','favourites-save','favourites-remove'])assert((await handler(req({action,kind:'shop',targetId,user_id:'victim',session_id:'other',customer_id:'victim'},undefined,'token'))).status===200);
 assert(calls.every(({data})=>data.user_id==='verified-customer'&&data.session_id==='live-session'&&!('customer_id'in data)));
 assert(calls[1].data.target_id===targetId);
 assert((await handler(req({action:'favourites-save',kind:'admin',targetId},undefined,'token'))).status===400);
 assert((await handler(req({action:'favourites-save',kind:'shop',targetId:'invalid'},undefined,'token'))).status===400);
});
Deno.test('saved people require verified customer identity and pass only validated fields',async()=>{
 const personId='aa021100-0000-4000-8000-000000000002';
 for(const action of ['people-list','people-save','people-remove'])assert((await make()(req({action,name:'Ali',personId}))).status===401);
 const calls:{action:string;data:Record<string,unknown>}[]=[];
 const handler=make({identity:async()=>({user_id:'verified-customer',session_id:'live-session'}),rpc:async(action:string,data:Record<string,unknown>)=>{calls.push({action,data});return{limit:6,people:[]};}});
 assert((await handler(req({action:'people-list',user_id:'victim',session_id:'other',customer_id:'victim'},undefined,'token'))).status===200);
 assert((await handler(req({action:'people-save',name:'Ali',customer_id:'victim'},undefined,'token'))).status===200);
 assert((await handler(req({action:'people-save',name:'Ali Jr',personId},undefined,'token'))).status===200);
 assert((await handler(req({action:'people-remove',personId},undefined,'token'))).status===200);
 assert(calls.every(({data})=>data.user_id==='verified-customer'&&data.session_id==='live-session'&&!('customer_id'in data)));
 assert(!('name' in calls[0].data)&&calls[1].data.name==='Ali'&&!('person_id' in calls[1].data));
 assert(calls[2].data.person_id===personId&&!('name' in calls[3].data)&&calls[3].data.person_id===personId);
 assert((await handler(req({action:'people-remove'},undefined,'token'))).status===400);
 assert((await handler(req({action:'people-remove',personId:'invalid'},undefined,'token'))).status===400);
 assert((await handler(req({action:'people-save',name:12},undefined,'token'))).status===400);
 assert((await handler(req({action:'people-save',name:'x'.repeat(201)},undefined,'token'))).status===400);
 for(const error of ['PEOPLE_LIMIT','PERSON_EXISTS','PERSON_NOT_FOUND']){
  const failing=make({identity:async()=>({user_id:'verified-customer',session_id:'live-session'}),rpc:async()=>{throw Error(error);}});
  const response=await failing(req({action:'people-save',name:'Ali'},undefined,'token'));
  assert(response.status===409&&(await response.json()).error===error);
 }
 const invalid=make({identity:async()=>({user_id:'verified-customer',session_id:'live-session'}),rpc:async()=>{throw Error('INVALID_PERSON_NAME');}});
 assert((await invalid(req({action:'people-save',name:'<b>'},undefined,'token'))).status===400);
});
Deno.test('a verified staff session receives a specific error without creating a customer profile',async()=>{
 const handler=make({socialIdentity:async()=>{throw Error('STAFF_ACCOUNT');},rpc:async()=>{throw Error('Unexpected customer RPC');}});
 const response=await handler(req({action:'social-status'},undefined,'verified-staff-token'));
 assert(response.status===403 && (await response.json()).error==='STAFF_ACCOUNT');
});
