import { appConfig } from './runtimeConfig';
import { scrubBreadcrumb, scrubEvent } from '../utils/errorReportScrubber';

// Sends crashes and unhandled errors to Sentry on hosted Test and Live, only when
// that site's configuration has a Sentry address; without one the SDK is never
// even downloaded. Reports never go straight to Sentry: hosted Test sends them
// through its gateway (/test-monitoring) and Live through the
// browser-error-report Function. Both keep visitors' addresses and cookies
// away from Sentry, rebuild each report from permitted fields, and accept
// reports for the configured project only.
const reportingEnvironments = { 'cloud-test': 'test', production: 'production' };

export const errorReportingEnabled = Boolean(reportingEnvironments[appConfig.environment] && appConfig.sentryDsn);

export const sentryOptions = (config = appConfig) => ({
  dsn: config.sentryDsn,
  // One environment name per site across website, server and apps.
  environment: reportingEnvironments[config.environment],
  release: config.release,
  ...(config.environment === 'production' ? {
    tunnel: `${config.supabaseUrl}/functions/v1/browser-error-report`,
    // The Supabase gateway requires the public (browser-safe) key.
    transportOptions: { headers: { apikey: config.supabasePublishableKey } },
  } : { tunnel: '/test-monitoring' }),
  sendDefaultPii: false,
  sendClientReports: false,
  // Errors only: no performance tracing, session replay, feedback or sessions
  // (session tracking is removed from the integrations below).
  tracesSampleRate: undefined,
  maxBreadcrumbs: 30,
  maxValueLength: 2000,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
});

export const initErrorReporting = async () => {
  if (!errorReportingEnabled) return null;
  try {
    // Loaded on demand: sites without a Sentry address never download it.
    const { init, breadcrumbsIntegration } = await import('@sentry/browser');
    init({
      ...sentryOptions(),
      integrations: (defaults) => [
        ...defaults.filter((integration) => !['Breadcrumbs', 'BrowserSession', 'Console'].includes(integration.name)),
        // Network and page-change breadcrumbs only (scrubbed); no clicks,
        // typing or console output.
        breadcrumbsIntegration({ console: false, dom: false, sentry: false }),
      ],
    });
    return true;
  } catch {
    // Reporting must never break the site.
    return null;
  }
};
