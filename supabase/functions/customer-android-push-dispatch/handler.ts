import { androidDeployment } from '../customer-auth/android-runtime.ts';
import { validCredential, type AndroidJob, type Credential, type FCMTarget, type Outcome } from './fcm.ts';
import { switchedOff } from '../_shared/switched-off.ts';
type Configuration = { apiUrl: string; projectId: string; packageName: string; mode: string; credential: Credential | null; enabled?: boolean; senderEmail?: string };
type Dependencies = { environment: string; appUrl: string; publicUrl: string; androidEnabled?: boolean; androidPushEnabled?: boolean;
  authorizeService: (token: string) => Promise<boolean>; authorizeDispatch?: (secret: string) => Promise<boolean>; configuration: () => Promise<Configuration>; claim: () => Promise<AndroidJob[]>;
  validate: (job: AndroidJob) => Promise<boolean>; finish: (job: AndroidJob, outcome: Outcome) => Promise<void>;
  token: (credential: Credential, target: FCMTarget) => Promise<string>; send: (job: AndroidJob, token: string, target: FCMTarget) => Promise<Outcome> };
export function createAndroidPushDispatcher(deps: Dependencies) {
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  return async (request: Request) => {
    // A wrong app or API address is a broken deployment, not a switch-off: no
    // marker. Live Android or Live Android push left off is an explicit setting.
    const runtime = androidDeployment(deps);
    if (!runtime) return reply(503, { error: 'PUSH_NOT_CONFIGURED' });
    if (runtime.environment === 'production' && (deps.androidEnabled !== true || deps.androidPushEnabled !== true)) return switchedOff('PUSH_NOT_CONFIGURED');
    const bearer = request.headers.get('authorization')?.replace(/^Bearer /i, '') || '';
    const dispatchSecret = request.headers.get('x-android-push-secret') || '';
    if (request.method !== 'POST') return reply(403, { error: 'FORBIDDEN' });
    try {
      const approved = runtime.environment === 'production' && /^[0-9a-f]{64}$/.test(dispatchSecret) && deps.authorizeDispatch
        ? await deps.authorizeDispatch(dispatchSecret)
        : /^[A-Za-z0-9._-]{32,4096}$/.test(bearer) && await deps.authorizeService(bearer);
      if (approved !== true) return reply(403, { error: 'FORBIDDEN' });
    } catch { return reply(403, { error: 'FORBIDDEN' }); }
    let stage = 'configuration';
    try {
      const config = await deps.configuration();
      const target: FCMTarget = { environment: runtime.environment, projectId: runtime.projectId, packageName: runtime.packageName,
        senderEmail: runtime.environment === 'cloud-test' ? 'barber-android-test-sender@barber-plus-plus-phone-test.iam.gserviceaccount.com' : config.senderEmail };
      if (runtime.environment === 'production' && config.enabled !== true) return switchedOff('PUSH_NOT_CONFIGURED');
      if (config.apiUrl !== runtime.apiUrl || config.projectId !== target.projectId || config.packageName !== target.packageName
        || !['capture', 'send'].includes(config.mode)
        || (config.mode === 'send' && !validCredential(config.credential, target))) return reply(503, { error: 'PUSH_NOT_CONFIGURED' });
      stage = 'claim'; const jobs = await deps.claim();
      if (!Array.isArray(jobs) || jobs.length > (runtime.environment === 'production' ? 20 : 3)) throw Error('INVALID_BATCH');
      let captured = 0, accepted = 0, failed = 0;
      for (const job of jobs) {
        stage = 'validation'; let outcome: Outcome = { outcome: 'cancelled' };
        if (job.projectId === target.projectId && job.packageName === target.packageName
          && (runtime.environment !== 'production' || job.environment === 'production') && await deps.validate(job) === true) {
          if (job.mode === 'capture' && config.mode === 'capture') outcome = { outcome: 'captured' };
          else if (job.mode === 'send' && config.mode === 'send' && config.credential) {
            stage = 'delivery';
            let token: string | null = null;
            try { token = await deps.token(config.credential, target); }
            catch {
              // No FCM send has been attempted. Live may use the existing bounded
              // queue backoff; the limited Test experiment keeps its old outcome.
              outcome = { outcome: runtime.environment === 'production' ? 'retryable' : 'failed' };
            }
            if (token !== null) {
              try {
                // Recheck ownership/token/version after credential acquisition.
                if (await deps.validate(job) === true) outcome = await deps.send(job, token, target);
              } catch {
                // Once send may have run, never classify uncertainty as retryable.
                outcome = { outcome: runtime.environment === 'production' ? 'uncertain' : 'failed' };
              }
            }
          }
        }
        stage = 'acknowledgment'; await deps.finish(job, outcome);
        if (outcome.outcome === 'captured') captured++; else if (outcome.outcome === 'sent') accepted++; else failed++;
      }
      return reply(200, { claimed: jobs.length, captured, accepted, failed });
    } catch { return reply(503, { error: 'PUSH_UNAVAILABLE', stage }); }
  };
}
