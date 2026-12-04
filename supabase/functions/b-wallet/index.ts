import 'jsr:@supabase/functions-js@2.89.0/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2.89.0';
import { customerIdentity } from '../_shared/customer-session.ts';
import { createTestBoundary } from '../_shared/test-boundary.ts';
import { createWalletHandler } from './handler.ts';
import { paymentControlsFromEnv, sandboxApi } from '../_shared/payment-controls.ts';
import { paymentMethodCatalog } from '../_shared/myfatoorah-methods.ts';
import { withErrorReporting } from '../_shared/error-reporting.ts';

const token = Deno.env.get('MYFATOORAH_SANDBOX_TOKEN') || '';
const environment = Deno.env.get('APP_ENV') || '';
const url = Deno.env.get('SUPABASE_URL') || '';
const appUrl = Deno.env.get('APP_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const boundary = createTestBoundary({ environment, appUrl, publicUrl: url,
  cloudTestProjectRef: Deno.env.get('CLOUD_TEST_PROJECT_REF'), cloudAccessKey: Deno.env.get('CLOUD_TEST_ACCESS_KEY') });
const controls = paymentControlsFromEnv();
// Live and every other deployment serve nothing here (fail closed).
const active = environment === 'cloud-test' && controls.sandbox && boundary.enabled && token && key;
if (active) {
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  Deno.serve(withErrorReporting('b-wallet', createWalletHandler({ token, acceptsNew: controls.acceptsCustomer, allows: boundary.allows,
    methods: paymentMethodCatalog({ api: sandboxApi, token }),
    identify: jwt => jwt ? customerIdentity(admin, jwt) : Promise.resolve(null),
    rpc: async (action, id, data) => {
      const result = await admin.rpc('b_wallet_topup_service', { p_action: action, p_id: id, p_data: data });
      if (result.error) throw Error(result.error.message);
      return result.data;
    },
  })));
} else Deno.serve(withErrorReporting('b-wallet', () => new Response(null, { status: 404 })));
