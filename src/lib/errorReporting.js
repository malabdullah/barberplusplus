import { appConfig } from './runtimeConfig';
import { scrubBreadcrumb, scrubEvent } from '../utils/errorReportScrubber';

// Sends crashes and unhandled errors to Sentry on hosted Test only. Live has no
// Sentry address in its configuration, so the SDK is never even downloaded.
// Reports go through the Test gateway (/test-monitoring), which keeps visitors'
// addresses away from Sentry and accepts reports for the configured project only.
export const errorReportingEnabled = appConfig.environment === 'cloud-test' && Boolean(appConfig.sentryDsn);

export const sentryOptions = (config = appConfig) => ({
  dsn: config.sentryDsn,
  // One environment name across website, server and apps.
  environment: 'test',
  release: config.release,
  tunnel: '/test-monitoring',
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
    // Loaded on demand: Live and visitors without reporting never download it.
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
