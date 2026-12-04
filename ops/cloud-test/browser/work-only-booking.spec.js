import { test, expect } from './fixtures.js';
import fs from 'node:fs';

// Choose a shop -> city -> shop list for a guest, both work-only staff roles
// (stored `admin` Super Admin and `agent` Admin) and a customer-capable manager.
// Work-only sessions browse as a guest and must not present their staff token;
// customer-capable sessions keep presenting theirs. Stops before checkout.
const state = JSON.parse(fs.readFileSync(new URL('../../../.cloud-test/credentials.json', import.meta.url)));
test.use({ browserName: process.env.CLOUD_TEST_BROWSER || 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const homes = { admin: /\/(admin|mfa)/, agent: /\/(admin|mfa)/, manager: /\/dashboard/ };
// Each role defaults to the shared synthetic account. Another existing synthetic
// Test account can be supplied without putting its password in a command line:
// either `bookingAccounts.<role>` in .cloud-test/credentials.json, or a private
// JSON file `{ "<role>": { "email": "...", "password": "..." } }` named by
// BARBER_TEST_BOOKING_ACCOUNTS. Only synthetic @barber.test accounts are accepted.
const overrides = { ...state.bookingAccounts, ...(process.env.BARBER_TEST_BOOKING_ACCOUNTS ? JSON.parse(fs.readFileSync(process.env.BARBER_TEST_BOOKING_ACCOUNTS, 'utf8')) : {}) };
function bookingAccount(role) {
  const account = overrides[role] || { email: `${role}@barber.test`, password: state.staffPassword };
  if (!/^[^\s@]+@barber\.test$/i.test(account.email || '') || !account.password) throw new Error(`Booking check needs a synthetic @barber.test account for ${role}`);
  return account;
}
async function signIn(page, role) {
  const account = bookingAccount(role);
  await page.goto('/login');
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('button[type="submit"]').click();
  // Platform roles may stop at two-step; the shared session already exists.
  await expect(page).toHaveURL(homes[role]);
}

for (const [session, workOnly, sendsToken] of [['guest', false, false], ['admin', true, false], ['agent', true, false], ['manager', false, true]]) {
  test(`${session}: Choose a shop lists shops for a city`, async ({ page }) => {
    const errors = []; const discovery = [];
    page.on('pageerror', error => errors.push(error.message));
    // Only a Supabase bearer counts; the Test gate's Basic credential does not.
    page.on('request', request => {
      if (!request.url().includes('customer-booking') || request.method() !== 'POST') return;
      const action = request.postDataJSON()?.action || '';
      if (action.startsWith('discovery-')) discovery.push(request.allHeaders().then(headers => ({ action, authorized: /^Bearer /i.test(headers.authorization || '') })));
    });
    await page.addInitScript(() => { localStorage.setItem('barber-language', 'en'); sessionStorage.removeItem('barber-customer-booking-draft'); localStorage.removeItem('barber-customer-booking-draft'); });
    if (session !== 'guest') await signIn(page, session);
    const searched = page.waitForResponse(response => response.url().includes('customer-booking') && response.request().postDataJSON()?.action === 'discovery-search');
    await page.goto('/book', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-work-account]')).toHaveCount(workOnly ? 1 : 0);
    if (workOnly) await expect(page.getByRole('link', { name: 'Use a customer account', exact: true })).toHaveAttribute('href', '/customer/sign-in?next=book');
    await page.locator('[data-booking-mode="shop"]').click();
    // Sharq has the synthetic published shops used by the other hosted checks.
    await expect(page.locator('#booking-governorate option').first()).toBeAttached();
    const sharq = page.getByRole('checkbox', { name: 'Sharq', exact: true });
    for (const value of await page.locator('#booking-governorate option').evaluateAll(options => options.map(option => option.value))) {
      await page.locator('#booking-governorate').selectOption(value);
      if (await sharq.count()) break;
    }
    await sharq.check();
    await page.getByRole('button', { name: 'Show shops', exact: true }).click();
    expect((await searched).status()).toBe(200);
    await expect(page.locator('.bf-results [data-provider-id]').first()).toBeVisible();
    await expect(page.getByText('Search is unavailable. Please try again.', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const sent = await Promise.all(discovery);
    expect(sent.map(item => item.action)).toEqual(expect.arrayContaining(['discovery-filters', 'discovery-search']));
    expect(sent.every(item => item.authorized === sendsToken)).toBe(true);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `.cloud-test/work-only-booking-${session}.png`, fullPage: true });
  });
}
