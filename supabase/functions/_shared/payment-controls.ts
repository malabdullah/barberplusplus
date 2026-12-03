// One place that decides whether a Function may take a new online payment.
//
// Only the hosted Test project and site may reach MyFatoorah, and only its
// sandbox. There is no Live provider configuration in this release: on Live,
// and anywhere else, every new payment is refused and no sandbox endpoint or
// token is ever used. Live activation is a separate, owner-approved release.
//
// PAYMENTS_PAUSE_NEW stops new payments (top-ups, wallet, split and card
// booking payments, and subscription checkouts) on the sandbox too. It never
// stops checking existing attempts, reconciling, or refunds already owed.
// Any value other than empty, "false" or "off" pauses, so a typo fails closed.

export const sandboxProject = 'https://qvkucvcjmojjbphlzlks.supabase.co';
export const sandboxSite = 'https://barber-test.alabdullah-cs.workers.dev';
export const sandboxApi = 'https://apitest.myfatoorah.com/v3/';

export type PaymentEnvironment = {
  environment: string;
  project: string;
  site: string;
  pause?: string | null;
};

export type PaymentControls = {
  // This deployment is the hosted Test sandbox and may reconcile and refund.
  sandbox: boolean;
  // This deployment may start a new payment right now.
  acceptsNew: boolean;
};

export function paymentsPaused(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim().toLowerCase();
  return !(raw === '' || raw === 'false' || raw === 'off');
}

export function paymentControls(env: PaymentEnvironment): PaymentControls {
  const sandbox = env.environment === 'cloud-test' && env.project === sandboxProject && env.site === sandboxSite;
  return { sandbox, acceptsNew: sandbox && !paymentsPaused(env.pause) };
}

export function paymentControlsFromEnv(): PaymentControls {
  return paymentControls({
    environment: Deno.env.get('APP_ENV') || '',
    project: Deno.env.get('SUPABASE_URL') || '',
    site: Deno.env.get('APP_URL') || '',
    pause: Deno.env.get('PAYMENTS_PAUSE_NEW'),
  });
}

export const PAYMENTS_PAUSED = 'PAYMENTS_PAUSED';
