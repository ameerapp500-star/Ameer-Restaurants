export function currencyFractionDigits(currency) {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError('رمز العملة غير صالح.');
  }
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new RangeError('العملة غير مدعومة.');
  }
}

export function toMinorUnits(amount, currency) {
  if (amount === null || amount === undefined || String(amount).trim() === '') throw new RangeError('أدخل سعراً صحيحاً غير سالب.');
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) throw new RangeError('أدخل سعراً صحيحاً غير سالب.');
  const minor = Math.round(value * (10 ** currencyFractionDigits(currency)));
  if (!Number.isSafeInteger(minor)) throw new RangeError('السعر أكبر من الحد المسموح.');
  return minor;
}

export function fromMinorUnits(amount, currency) {
  const minor = Number(amount);
  if (!Number.isSafeInteger(minor) || minor < 0) throw new RangeError('قيمة السعر المخزنة غير صالحة.');
  return minor / (10 ** currencyFractionDigits(currency));
}

export function formatMenuPrice(amount, currency, locale = 'ar-IQ') {
  const digits = currencyFractionDigits(currency);
  const value = fromMinorUnits(amount, currency);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value) + ' ' + currency;
}

export function formatCurrencyAmount(amount, currency, locale = 'ar-IQ') {
  const digits = currencyFractionDigits(currency);
  const value = fromMinorUnits(Number(amount || 0), currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
