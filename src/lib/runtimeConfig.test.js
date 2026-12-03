import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  delete window.__BARBER_CONFIG__;
  vi.resetModules();
});

it('enables subscription pages in production without enabling Test previews', async () => {
  window.__BARBER_CONFIG__ = {
    environment: 'production',
    appUrl: 'https://www.barberplusplus.com',
    supabaseUrl: 'https://backend.example.com',
    supabasePublishableKey: 'sb_publishable_example',
  };
  const runtime = await import('./runtimeConfig');
  expect(runtime.subscriptionFeaturesEnabled).toBe(true);
  expect(runtime.isTest).toBe(false);
});

it('keeps subscriptions available on the separately configured hosted Test', async () => {
  window.__BARBER_CONFIG__ = {
    environment: 'cloud-test',
    appUrl: 'https://barber-test.alabdullah-cs.workers.dev',
    supabaseUrl: 'https://qvkucvcjmojjbphlzlks.supabase.co',
    cloudTestProjectRef: 'qvkucvcjmojjbphlzlks',
    supabasePublishableKey: 'sb_publishable_example',
  };
  const runtime = await import('./runtimeConfig');
  expect(runtime.subscriptionFeaturesEnabled).toBe(true);
  expect(runtime.isTest).toBe(true);
});

it('keeps B-Wallet and online payments off on Live, even if a config tries to resume them', async () => {
  window.__BARBER_CONFIG__ = {
    environment: 'production',
    appUrl: 'https://www.barberplusplus.com',
    supabaseUrl: 'https://backend.example.com',
    supabasePublishableKey: 'sb_publishable_example',
    payments: { paused: false },
  };
  const runtime = await import('./runtimeConfig');
  expect(runtime.walletTestEnvironment).toBe(false);
  expect(runtime.onlinePaymentsEnabled).toBe(false);
  expect(runtime.subscriptionPaymentsEnabled).toBe(false);
});

it('runs online payments on the hosted Test sandbox and lets a configured pause stop them', async () => {
  const sandbox = {
    environment: 'cloud-test',
    appUrl: 'https://barber-test.alabdullah-cs.workers.dev',
    supabaseUrl: 'https://qvkucvcjmojjbphlzlks.supabase.co',
    cloudTestProjectRef: 'qvkucvcjmojjbphlzlks',
    supabasePublishableKey: 'sb_publishable_example',
  };
  window.__BARBER_CONFIG__ = sandbox;
  expect((await import('./runtimeConfig')).onlinePaymentsEnabled).toBe(true);
  vi.resetModules();
  window.__BARBER_CONFIG__ = { ...sandbox, payments: { paused: true } };
  const paused = await import('./runtimeConfig');
  expect(paused.walletTestEnvironment).toBe(true);
  expect(paused.onlinePaymentsEnabled).toBe(false);
  expect(paused.subscriptionPaymentsEnabled).toBe(false);
  vi.resetModules();
  window.__BARBER_CONFIG__ = { ...sandbox, payments: { subscriptionsPaused: true } };
  const subscriptionsOnly = await import('./runtimeConfig');
  expect(subscriptionsOnly.onlinePaymentsEnabled).toBe(true);
  expect(subscriptionsOnly.subscriptionPaymentsEnabled).toBe(false);
});
