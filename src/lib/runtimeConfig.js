import { validateRuntimeConfig } from './runtimeConfigValidation';

const injectedConfig = typeof window !== 'undefined' ? window.__BARBER_CONFIG__ : null;

const localConfig = {
  environment: import.meta.env.VITE_APP_ENV || import.meta.env.MODE,
  appUrl: import.meta.env.VITE_APP_URL || (typeof window !== 'undefined' ? window.location.origin : ''),
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabasePublishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  release: import.meta.env.VITE_APP_RELEASE || 'local',
  cloudTestProjectRef: import.meta.env.VITE_CLOUD_TEST_PROJECT_REF,
};

export const appConfig = validateRuntimeConfig(
  injectedConfig?.environment ? injectedConfig : localConfig
);

export const isTest = ['test', 'development', 'cloud-test'].includes(appConfig.environment);

// Customer routes have their own isolated Auth client in Test and production.
export const customerFeaturesEnabled = isTest || appConfig.environment === 'production';

export const subscriptionFeaturesEnabled = isTest || appConfig.environment === 'production';

export const settlementFeaturesEnabled = isTest || appConfig.environment === 'production';

// The hosted Test sandbox is the only place B-Wallet and MyFatoorah run. On
// Live they stay off: there is no configuration here that turns them on.
export const walletTestEnvironment = appConfig.environment === 'cloud-test'
  && appConfig.cloudTestProjectRef === 'qvkucvcjmojjbphlzlks';

// New online payments (top-ups, wallet, split, card, pay after approval and
// subscription checkouts). A pause hides them; balances, payment checks and
// refunds stay visible. The backend enforces the same rule on its own.
export const onlinePaymentsEnabled = walletTestEnvironment && appConfig.customerPaymentsPaused !== true;

// New shop subscription and extra-place checkouts, paused separately. The
// provider-wide pause (payments.paused) stops both.
export const subscriptionPaymentsEnabled = walletTestEnvironment && appConfig.subscriptionPaymentsPaused !== true;
