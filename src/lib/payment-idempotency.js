const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function paymentPayloadFingerprint(payment) {
  return JSON.stringify({
    subscription_id: payment.subscription_id,
    amount_minor: payment.amount_minor,
    currency: payment.currency,
    payment_method: payment.payment_method,
    reference: String(payment.reference ?? '').trim(),
    notes: String(payment.notes ?? '').trim()
  });
}

function createSecureUuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

export function getPaymentIdempotencyKey({ storage, subscriptionId, payment, currentFingerprint = '', currentKey = '', createKey = createSecureUuid }) {
  const fingerprint = paymentPayloadFingerprint(payment);
  if (currentFingerprint === fingerprint && UUID.test(currentKey)) return { key: currentKey, fingerprint };
  const storageKey = 'ameer:subscription-payment:' + subscriptionId;
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
    if (saved?.fingerprint === fingerprint && UUID.test(saved.key || '')) return { key: saved.key, fingerprint };
  } catch {}
  const key = createKey();
  if (typeof key !== 'string' || !UUID.test(key)) throw new Error('تعذر إنشاء معرّف آمن لعملية الدفع.');
  try { storage?.setItem(storageKey, JSON.stringify({ fingerprint, key })); } catch {}
  return { key, fingerprint };
}

export function clearPaymentIdempotencyKey(storage, subscriptionId, fingerprint) {
  const storageKey = 'ameer:subscription-payment:' + subscriptionId;
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
    if (saved?.fingerprint === fingerprint) storage?.removeItem(storageKey);
  } catch {}
}