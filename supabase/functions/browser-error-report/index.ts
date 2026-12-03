import 'jsr:@supabase/functions-js@2.89.0/edge-runtime.d.ts';
import { createBrowserErrorReportHandler } from './handler.ts';

// Not wrapped in withErrorReporting: a failing relay must not report itself.
Deno.serve(createBrowserErrorReportHandler({
  environment: Deno.env.get('APP_ENV') || '',
  appUrl: Deno.env.get('APP_URL') || '',
  dsn: Deno.env.get('SENTRY_DSN_WEB') || '',
}));
