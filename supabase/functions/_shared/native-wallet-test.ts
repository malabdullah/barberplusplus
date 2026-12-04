export const nativeWalletReturnUrl = 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return';

// Marker '1': installed native Test builds from before 4 December 2026. They
// keep their existing behaviour (pay at the shop for bookings; MyFatoorah's own
// page for top-ups). Marker '2': native Test builds that understand MyFatoorah
// checkout and the payment method list. Any other value is no marker.
export function requestsNativeWallet(req: Request): boolean {
  return ['1', '2'].includes(req.headers.get('x-barber-native-wallet') || '');
}

export function requestsNativeMyFatoorah(req: Request): boolean {
  return req.headers.get('x-barber-native-wallet') === '2';
}
