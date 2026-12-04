import { describe, expect, it } from 'vitest';
import { scrubBreadcrumb, scrubEvent, scrubText, stripUrl } from './errorReportScrubber';

describe('error report scrubbing', () => {
  it('removes personal data and secrets from free text', () => {
    const text = scrubText('Booking for sara.k+test@example.com phone +965 9876 5432 / 99887766 card 4111 1111 1111 1111 '
      + 'id 3f2b1c4d-1111-4a2b-9c3d-1234567890ab token=abc123 Bearer abcdefghijklmnop eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl '
      + 'key sb_secret_abcdef share ' + 'a'.repeat(64));
    for (const leak of ['sara', 'example.com', '9876', '99887766', '4111', '3f2b1c4d', 'abc123', 'abcdefghijklmnop', 'eyJ', 'sb_secret', 'aaaa']) {
      expect(text).not.toContain(leak);
    }
    expect(text).toContain('[email]');
    expect(text).toContain('[phone]');
    expect(text).toContain('[number]');
  });

  it('keeps short diagnostic numbers, line numbers and dates readable', () => {
    expect(scrubText('HTTP 503 at app.js:12:4056 on 2026-12-03')).toBe('HTTP 503 at app.js:12:4056 on 2026-12-03');
  });

  it('drops query strings and fragments, where returns and share links keep secrets', () => {
    expect(stripUrl('https://test.example/booking/share#' + 'f'.repeat(64))).toBe('https://test.example/booking/share');
    expect(stripUrl('/book?payment=return&paymentId=123')).toBe('/book');
    expect(scrubText('failed https://x.example/customer/auth-callback#access_token=abc&refresh_token=def'))
      .toBe('failed https://x.example/customer/auth-callback');
  });

  it('removes the user, request details, variables and sensitive fields from events', () => {
    const event = scrubEvent({
      user: { id: 'u1', email: 'a@b.co', ip_address: '1.2.3.4' },
      server_name: 'host',
      request: { url: 'https://t.example/book?phone=99887766', headers: { Cookie: 'x' }, cookies: { a: 'b' }, data: { name: 'Sara' } },
      exception: { values: [{ type: 'Error', value: 'Customer a@b.co not found', stacktrace: { frames: [{ filename: 'https://t.example/assets/app.js?v=1', vars: { phone: '99887766' } }] } }] },
      tags: { role: 'manager', customer_phone: '99887766' },
      extra: { body: { customerName: 'Sara', note: 'call 99887766', nested: { email: 'a@b.co' } } },
      contexts: { browser: { name: 'Chrome' }, booking: { phone: '1', status_code: 500 } },
      breadcrumbs: [
        { category: 'ui.click', message: 'button Sara' },
        { category: 'console', message: 'a@b.co' },
        { category: 'fetch', data: { url: '/test-api/customer-booking?x=1', method: 'POST', status_code: 500 } },
      ],
    });
    const serialized = JSON.stringify(event);
    for (const leak of ['a@b.co', '99887766', 'Sara', '1.2.3.4', 'Cookie', '"host"', 'v=1', 'x=1']) {
      expect(serialized).not.toContain(leak);
    }
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://t.example/book' });
    expect(event.tags.role).toBe('manager');
    expect(event.contexts.browser.name).toBe('Chrome');
    expect(event.contexts.booking.status_code).toBe(500);
    expect(event.breadcrumbs).toEqual([{ category: 'fetch', data: { url: '/test-api/customer-booking', method: 'POST', status_code: 500 } }]);
    expect(event.exception.values[0].value).toBe('Customer [email] not found');
  });

  it('catches phone numbers in Arabic digits and with dots or brackets', () => {
    for (const phone of ['٩٩٨٨٧٧٦٦', '۹۹۸۸۷۷۶۶', '+٩٦٥ ٩٩٨٨ ٧٧٦٦', '(+965) 9876.5432', '9876.5432', '0096599887766']) {
      expect(scrubText(`هاتف ${phone}`)).toMatch(/^هاتف \[(phone|number)\]$/);
    }
  });

  it('redacts sign-in tokens in short addresses and text, and IP addresses', () => {
    const text = scrubText('/customer/auth-callback#access_token=abc&refresh_token=v1abc refresh_token=abcd1234xy access_token: shorttok '
      + 'connect 10.20.30.40:5432 from 203.0.113.9 and 2001:db8::1');
    for (const leak of ['abc&', 'v1abc', 'abcd1234xy', 'shorttok', '10.20.30.40', '203.0.113.9', '2001:db8']) {
      expect(text).not.toContain(leak);
    }
    expect(text).toContain('/customer/auth-callback');
    expect(text).toContain('[ip]:5432');
    expect(scrubText('at 12:30:45 on 2026-12-03 11:24 version 11.23.0')).toBe('at 12:30:45 on 2026-12-03 11:24 version 11.23.0');
  });

  it('redacts camelCase personal field names but keeps diagnostic names', () => {
    const event = scrubEvent({ extra: { fullName: 'Sara', displayName: 'S', customerPhone: '1', barberName: 'Ali', fileName: 'app.js', statusCode: 500 } });
    expect(event.extra).toEqual({ fullName: '[redacted]', displayName: '[redacted]', customerPhone: '[redacted]', barberName: '[redacted]', fileName: 'app.js', statusCode: 500 });
  });

  it('stays fast and bounded on very long text', () => {
    const long = `${'a'.repeat(100000)}@${'b'.repeat(100000)}`;
    const started = performance.now();
    const text = scrubText(long);
    expect(performance.now() - started).toBeLessThan(200);
    expect(text.length).toBeLessThan(4100);
    expect(text.endsWith('…[truncated]')).toBe(true);
  });

  it('drops click, typing and console breadcrumbs', () => {
    expect(scrubBreadcrumb({ category: 'ui.input' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/a?x=1', to: '/b#y' } }).data).toEqual({ from: '/a', to: '/b' });
  });
});
