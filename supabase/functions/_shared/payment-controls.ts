// One place that decides whether a Function may take a new online payment.
//
// Only the hosted Test project and site may reach MyFatoorah, and only its
// sandbox. There is no Live provider configuration in this release: on Live,
// and anywhere else, every new payment is refused and no sandbox endpoint or
// token is ever used. Live activation is a separate, owner-approved release.
//
// Pause switches (sandbox only; Live never takes new payments):
// - PAYMENTS_PAUSE_CUSTOMER: new customer payments (card, wallet, split and
//   pay-after-approval booking payments, and B-Wallet top-ups).
// - PAYMENTS_PAUSE_SUBSCRIPTIONS: new shop subscription and extra-place checkouts.
// - PAYMENTS_PAUSE_NEW: provider-wide override that pauses both.
// No switch ever stops checking existing attempts, reconciling, or refunds
// already owed. Any value other than empty, "false" or "off" pauses, so a typo
// fails closed.

export const sandboxProject = 'https://qvkucvcjmojjbphlzlks.supabase.co';
export const sandboxSite = 'https://barber-test.alabdullah-cs.workers.dev';
export const sandboxApi = 'https://apitest.myfatoorah.com/v3/';

export type PaymentEnvironment = {
  environment: string;
  project: string;
  site: string;
  pause?: string | null;
  pauseCustomer?: string | null;
  pauseSubscriptions?: string | null;
};

export type PaymentControls = {
  // This deployment is the hosted Test sandbox and may reconcile and refund.
  sandbox: boolean;
  // This deployment may start a new customer payment (booking or top-up).
  acceptsCustomer: boolean;
  // This deployment may start a new shop subscription payment.
  acceptsSubscriptions: boolean;
};

export function paymentsPaused(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim().toLowerCase();
  return !(raw === '' || raw === 'false' || raw === 'off');
}

export function paymentControls(env: PaymentEnvironment): PaymentControls {
  const sandbox = env.environment === 'cloud-test' && env.project === sandboxProject && env.site === sandboxSite;
  const all = paymentsPaused(env.pause);
  return {
    sandbox,
    acceptsCustomer: sandbox && !all && !paymentsPaused(env.pauseCustomer),
    acceptsSubscriptions: sandbox && !all && !paymentsPaused(env.pauseSubscriptions),
  };
}

export function paymentControlsFromEnv(): PaymentControls {
  return paymentControls({
    environment: Deno.env.get('APP_ENV') || '',
    project: Deno.env.get('SUPABASE_URL') || '',
    site: Deno.env.get('APP_URL') || '',
    pause: Deno.env.get('PAYMENTS_PAUSE_NEW'),
    pauseCustomer: Deno.env.get('PAYMENTS_PAUSE_CUSTOMER'),
    pauseSubscriptions: Deno.env.get('PAYMENTS_PAUSE_SUBSCRIPTIONS'),
  });
}

export const PAYMENTS_PAUSED = 'PAYMENTS_PAUSED';
