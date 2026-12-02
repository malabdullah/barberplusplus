// Reads a small UTF-8 request body, refusing anything over 8 KiB.
export async function bodyText(req: Request, limit = 8192) {
  const reader = req.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let amount = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      amount += value.byteLength;
      if (amount > limit) throw new Error('BODY_TOO_LARGE');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
