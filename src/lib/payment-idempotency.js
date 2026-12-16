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

export function getPaymentIdempotencyKey({ storage, subscriptionId, payment, currentFingerprint = '', currentKey = '', createKey = () => crypto.randomUUID() }) {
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