import { expect, it, vi } from 'vitest';
vi.mock('../../services/customerBooking.service', () => ({ customerBookingService: {} }));
import { onlinePaymentLink } from './BookingPaymentReturn';
it('allows only the pinned MyFatoorah sandbox checkout origin', () => {
  expect(onlinePaymentLink('https://demo.myfatoorah.com/KWT/ie/example')).toBe('https://demo.myfatoorah.com/KWT/ie/example');
  for (const url of ['https://demo.myfatoorah.com.evil.test/pay', 'https://user:secret@demo.myfatoorah.com/pay', 'javascript:alert(1)', 'https://portal.myfatoorah.com/pay', 'https://sandbox.upayments.com/?session_id=valid-test-session']) expect(onlinePaymentLink(url)).toBe('');
});
