import { createHmac, timingSafeEqual } from 'node:crypto';

// Valida o header x-signature. Mesmo válido, o pagamento ainda deve ser consultado na API do MP
export function verifySignature({ signature, requestId, dataId, secret }) {
  if (!signature || !dataId || !secret) return false;
  const parts = Object.fromEntries(signature.split(',').map((p) => p.trim().split('=')));
  if (!parts.ts || !/^[a-f0-9]{64}$/.test(parts.v1 ?? '')) return false;
  const manifest = `id:${String(dataId).toLowerCase()};${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest();
  return timingSafeEqual(expected, Buffer.from(parts.v1, 'hex'));
}
