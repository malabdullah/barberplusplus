import { strict as assert } from 'node:assert';
import { paymentControls, paymentsPaused, sandboxProject, sandboxSite } from './payment-controls.ts';

const sandbox = { environment: 'cloud-test', project: sandboxProject, site: sandboxSite };

Deno.test('only the hosted Test project and site are the payment sandbox', () => {
  assert.deepEqual(paymentControls(sandbox), { sandbox: true, acceptsNew: true });
  for (const env of [
    { ...sandbox, environment: 'production' },
    { ...sandbox, environment: 'test' },
    { ...sandbox, project: 'https://abcdefghijklmnopqrst.supabase.co' },
    { ...sandbox, site: 'https://example.com' },
    { environment: 'production', project: 'https://api.example.com', site: 'https://example.com' },
    { environment: '', project: '', site: '' },
  ]) assert.deepEqual(paymentControls(env), { sandbox: false, acceptsNew: false });
});

Deno.test('a pause stops new payments but keeps the sandbox for checks and refunds', () => {
  for (const pause of ['true', 'TRUE ', '1', 'yes', 'paused', 'all', 'flase']) {
    assert.equal(paymentsPaused(pause), true, pause);
    assert.deepEqual(paymentControls({ ...sandbox, pause }), { sandbox: true, acceptsNew: false });
  }
  for (const pause of [undefined, null, '', ' ', 'false', 'OFF', 'off']) {
    assert.equal(paymentsPaused(pause), false, String(pause));
    assert.deepEqual(paymentControls({ ...sandbox, pause }), { sandbox: true, acceptsNew: true });
  }
});

Deno.test('Live never accepts new payments, paused or not', () => {
  for (const pause of [undefined, 'false', 'true']) {
    assert.equal(paymentControls({ environment: 'production', project: sandboxProject, site: sandboxSite, pause }).acceptsNew, false);
  }
});
