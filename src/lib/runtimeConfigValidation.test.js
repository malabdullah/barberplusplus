import { describe, expect, it } from 'vitest';
import { validateRuntimeConfig } from './runtimeConfigValidation';

const localAnonKey = [
  btoa(JSON.stringify({ alg: 'none' })),
  btoa(JSON.stringify({ role: 'anon' })),
  'test-signature',
].join('.');

describe('validateRuntimeConfig', () => {
  it('requires Cloud Test to explicitly select its own HTTPS backend', () => {
    const config = { environment: 'cloud-test', appUrl: 'https://test.example.com', cloudTestProjectRef: 'abcdefghijklmnopqrst', supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co', supabasePublishableKey: 'sb_publishable_example' };
    expect(validateRuntimeConfig(config).environment).toBe('cloud-test');
    expect(() => validateRuntimeConfig({...config, supabaseUrl: 'https://another.supabase.co'})).toThrow(/selected Supabase project/);
    expect(() => validateRuntimeConfig({...config, appUrl: 'http://test.example.com'})).toThrow(/HTTPS/);
  });
  it('keeps online payments running unless a pause is configured, and treats any malformed pause as paused', () => {
    const config = { environment: 'cloud-test', appUrl: 'https://test.example.com', cloudTestProjectRef: 'abcdefghijklmnopqrst', supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co', supabasePublishableKey: 'sb_publishable_example' };
    expect(validateRuntimeConfig(config).paymentsPaused).toBe(false);
    expect(validateRuntimeConfig({ ...config, payments: null }).paymentsPaused).toBe(false);
    expect(validateRuntimeConfig({ ...config, payments: { paused: false } }).paymentsPaused).toBe(false);
    expect(validateRuntimeConfig({ ...config, payments: {} }).paymentsPaused).toBe(false);
    for (const payments of [{ paused: true }, { paused: 'false' }, 'paused', true, []]) {
      const result = validateRuntimeConfig({ ...config, payments });
      expect([result.paymentsPaused, result.customerPaymentsPaused, result.subscriptionPaymentsPaused]).toEqual([true, true, true]);
    }
    const customer = validateRuntimeConfig({ ...config, payments: { customerPaused: true } });
    expect([customer.paymentsPaused, customer.customerPaymentsPaused, customer.subscriptionPaymentsPaused]).toEqual([false, true, false]);
    const subscriptions = validateRuntimeConfig({ ...config, payments: { subscriptionsPaused: 1 } });
    expect([subscriptions.customerPaymentsPaused, subscriptions.subscriptionPaymentsPaused]).toEqual([false, true]);
  });
  it('turns error reporting on for hosted Test and Live only, and only with a real Sentry address', () => {
    const config = { environment: 'cloud-test', appUrl: 'https://test.example.com', cloudTestProjectRef: 'abcdefghijklmnopqrst', supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co', supabasePublishableKey: 'sb_publishable_example' };
    const dsn = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
    expect(validateRuntimeConfig(config).sentryDsn).toBeUndefined();
    expect(validateRuntimeConfig({ ...config, sentryDsn: dsn }).sentryDsn).toBe(dsn);
    for (const sentryDsn of ['', 'https://example.com/1', `${dsn}?x=1`, 'http://0123456789abcdef0123456789abcdef@o1.ingest.sentry.io/1', 42]) {
      expect(validateRuntimeConfig({ ...config, sentryDsn }).sentryDsn).toBeUndefined();
    }
    const production = { environment: 'production', appUrl: 'https://app.example.com', supabaseUrl: 'https://api.example.com', supabasePublishableKey: 'sb_publishable_example', sentryDsn: dsn };
    expect(validateRuntimeConfig(production).sentryDsn).toBe(dsn);
    expect(validateRuntimeConfig({ ...production, sentryDsn: '' }).sentryDsn).toBeUndefined();
    const development = { environment: 'development', appUrl: 'http://localhost:5173', supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: 'sb_publishable_example', sentryDsn: dsn };
    expect(validateRuntimeConfig(development).sentryDsn).toBeUndefined();
  });
  it('accepts loopback HTTP for development', () => {
    expect(validateRuntimeConfig({
      environment: 'development',
      appUrl: 'http://127.0.0.1:5173',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: localAnonKey,
    })).toMatchObject({ environment: 'development' });
  });

  it('rejects a remote backend in development', () => {
    expect(() => validateRuntimeConfig({
      environment: 'development',
      appUrl: 'http://127.0.0.1:5173',
      supabaseUrl: 'https://database.example.com',
      supabasePublishableKey: localAnonKey,
    })).toThrow(/loopback host/);
  });

  it('requires HTTPS for production', () => {
    expect(() => validateRuntimeConfig({
      environment: 'production',
      appUrl: 'https://staging.example.com',
      supabaseUrl: 'http://database.example.com',
      supabasePublishableKey: 'sb_publishable_example',
    })).toThrow(/HTTPS/);
  });

  it('rejects secret keys in browser configuration', () => {
    expect(() => validateRuntimeConfig({
      environment: 'production',
      appUrl: 'https://app.example.com',
      supabaseUrl: 'https://database.example.com',
      supabasePublishableKey: 'sb_secret_do_not_expose',
    })).toThrow(/publishable/);
  });

  it('rejects credentials and paths in configured origins', () => {
    expect(() => validateRuntimeConfig({
      environment: 'production',
      appUrl: 'https://user:password@app.example.com/private',
      supabaseUrl: 'https://database.example.com',
      supabasePublishableKey: 'sb_publishable_example',
    })).toThrow(/without credentials/);
  });

  it('rejects unknown environment names', () => {
    expect(() => validateRuntimeConfig({
      environment: 'preview',
      appUrl: 'https://app.example.com',
      supabaseUrl: 'https://database.example.com',
      supabasePublishableKey: 'sb_publishable_example',
    })).toThrow(/APP_ENV/);
  });
});
