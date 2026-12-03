import { afterEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
vi.mock('@sentry/browser', () => ({
  init,
  breadcrumbsIntegration: (options) => ({ name: 'Breadcrumbs', options }),
}));

const dsn = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
const cloudTest = {
  environment: 'cloud-test', appUrl: 'https://test.example.com', cloudTestProjectRef: 'abcdefghijklmnopqrst',
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co', supabasePublishableKey: 'sb_publishable_example', release: 'abc',
};

afterEach(() => {
  delete window.__BARBER_CONFIG__;
  init.mockClear();
  vi.resetModules();
});

describe('error reporting', () => {
  it('stays off on Live without an address', async () => {
    window.__BARBER_CONFIG__ = { environment: 'production', appUrl: 'https://app.example.com', supabaseUrl: 'https://api.example.com', supabasePublishableKey: 'sb_publishable_example' };
    const reporting = await import('./errorReporting');
    expect(reporting.errorReportingEnabled).toBe(false);
    expect(await reporting.initErrorReporting()).toBeNull();
    expect(init).not.toHaveBeenCalled();
  });

  it('on Live sends through the browser-error-report Function, labelled production', async () => {
    window.__BARBER_CONFIG__ = { environment: 'production', appUrl: 'https://app.example.com', supabaseUrl: 'https://api.example.com', supabasePublishableKey: 'sb_publishable_example', release: 'abc', sentryDsn: dsn };
    const reporting = await import('./errorReporting');
    await reporting.initErrorReporting();
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0][0];
    expect(options).toMatchObject({
      dsn, environment: 'production', release: 'abc', sendDefaultPii: false,
      tunnel: 'https://api.example.com/functions/v1/browser-error-report',
      transportOptions: { headers: { apikey: 'sb_publishable_example' } },
    });
    expect(options.tracesSampleRate).toBeUndefined();
  });

  it('never starts in local development, even with an address', async () => {
    window.__BARBER_CONFIG__ = { environment: 'development', appUrl: 'http://localhost:5173', supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: 'sb_publishable_example', sentryDsn: dsn };
    const reporting = await import('./errorReporting');
    expect(await reporting.initErrorReporting()).toBeNull();
    expect(init).not.toHaveBeenCalled();
  });

  it('stays off on hosted Test without an address', async () => {
    window.__BARBER_CONFIG__ = cloudTest;
    const reporting = await import('./errorReporting');
    expect(await reporting.initErrorReporting()).toBeNull();
    expect(init).not.toHaveBeenCalled();
  });

  it('on hosted Test sends errors only, through the gateway, with personal data off and scrubbing on', async () => {
    window.__BARBER_CONFIG__ = { ...cloudTest, sentryDsn: dsn };
    const reporting = await import('./errorReporting');
    const { scrubBreadcrumb, scrubEvent } = await import('../utils/errorReportScrubber');
    await reporting.initErrorReporting();
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0][0];
    expect(options).toMatchObject({ dsn, environment: 'test', release: 'abc', tunnel: '/test-monitoring', sendDefaultPii: false });
    expect(options.tracesSampleRate).toBeUndefined();
    expect(options).not.toHaveProperty('replaysSessionSampleRate');
    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeBreadcrumb).toBe(scrubBreadcrumb);
    const integrations = options.integrations([{ name: 'Breadcrumbs' }, { name: 'BrowserSession' }, { name: 'Console' }, { name: 'GlobalHandlers' }]);
    expect(integrations).toEqual([{ name: 'GlobalHandlers' }, { name: 'Breadcrumbs', options: { console: false, dom: false, sentry: false } }]);
  });
});
