import { strict as assert } from 'node:assert';
import { paymentControls, paymentsPaused, sandboxProject, sandboxSite } from './payment-controls.ts';

const sandbox = { environment: 'cloud-test', project: sandboxProject, site: sandboxSite };
const open = { sandbox: true, acceptsCustomer: true, acceptsSubscriptions: true };
const closed = { sandbox: false, acceptsCustomer: false, acceptsSubscriptions: false };

Deno.test('only the hosted Test project and site are the payment sandbox', () => {
  assert.deepEqual(paymentControls(sandbox), open);
  for (const env of [
    { ...sandbox, environment: 'production' },
    { ...sandbox, environment: 'test' },
    { ...sandbox, project: 'https://abcdefghijklmnopqrst.supabase.co' },
    { ...sandbox, site: 'https://example.com' },
    { ...sandbox, site: sandboxSite + '/' },
    { environment: 'production', project: 'https://api.example.com', site: 'https://example.com' },
    { environment: '', project: '', site: '' },
  ]) assert.deepEqual(paymentControls(env), closed);
});

Deno.test('pause values: anything but empty, false or off pauses', () => {
  for (const pause of ['true', 'TRUE ', '1', 'yes', 'paused', 'all', 'flase']) assert.equal(paymentsPaused(pause), true, pause);
  for (const pause of [undefined, null, '', ' ', 'false', 'OFF', 'off']) assert.equal(paymentsPaused(pause), false, String(pause));
});

Deno.test('customer and subscription switches are separate; the override pauses both; the sandbox stays for checks', () => {
  const cases: [Record<string, string>, boolean, boolean][] = [
    [{}, true, true],
    [{ pauseCustomer: 'true' }, false, true],
    [{ pauseSubscriptions: 'true' }, true, false],
    [{ pauseCustomer: 'true', pauseSubscriptions: 'true' }, false, false],
    [{ pause: 'true' }, false, false],
    [{ pause: 'true', pauseCustomer: 'false', pauseSubscriptions: 'off' }, false, false],
    [{ pause: 'false', pauseCustomer: 'typo' }, false, true],
  ];
  for (const [flags, customer, subscriptions] of cases) {
    assert.deepEqual(paymentControls({ ...sandbox, ...flags }), { sandbox: true, acceptsCustomer: customer, acceptsSubscriptions: subscriptions }, JSON.stringify(flags));
  }
});

Deno.test('Live never accepts new payments under any switch combination', () => {
  for (const pause of [undefined, 'false', 'true']) for (const pauseCustomer of [undefined, 'false']) {
    assert.deepEqual(paymentControls({ environment: 'production', project: sandboxProject, site: sandboxSite, pause, pauseCustomer, pauseSubscriptions: 'false' }), closed);
  }
});
