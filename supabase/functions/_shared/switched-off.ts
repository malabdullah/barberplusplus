// A feature deliberately switched off by an explicit setting (enabled = false,
// new requests off, Live Android not enabled) answers 503 with this marker
// header. A deployment whose app or API address does not match its runtime is
// a broken configuration, not a switch-off, and must not use it. Test error
// reporting (error-reporting.ts) skips answers that carry it and reports
// every other 5xx, including a 503 for a real outage or a broken configuration. The JSON body and status stay exactly as before.
export const SWITCHED_OFF_HEADER = 'x-barber-switched-off';

export function switchedOff(code: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error: code }, { status: 503, headers: { 'Cache-Control': 'no-store', ...headers, [SWITCHED_OFF_HEADER]: '1' } });
}
