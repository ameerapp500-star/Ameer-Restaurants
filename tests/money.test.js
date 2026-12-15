import test from 'node:test';
import assert from 'node:assert/strict';
import { currencyFractionDigits, toMinorUnits, fromMinorUnits, formatMenuPrice, formatCurrencyAmount } from '../src/lib/money.js';

test('uses the correct minor-unit precision for supported restaurant currencies', () => {
  assert.equal(currencyFractionDigits('IQD'), 0);
  assert.equal(currencyFractionDigits('USD'), 2);
  assert.equal(currencyFractionDigits('KWD'), 3);
  assert.equal(currencyFractionDigits('JPY'), 0);
});

test('converts prices to and from minor units without currency drift', () => {
  assert.equal(toMinorUnits('1250', 'IQD'), 1250);
  assert.equal(toMinorUnits('12.34', 'USD'), 1234);
  assert.equal(toMinorUnits('1.234', 'KWD'), 1234);
  assert.equal(fromMinorUnits(1250, 'IQD'), 1250);
  assert.equal(fromMinorUnits(1234, 'USD'), 12.34);
  assert.equal(fromMinorUnits(1234, 'KWD'), 1.234);
});

test('rounds excess fractional digits to the currency precision', () => {
  assert.equal(toMinorUnits('12.345', 'USD'), 1235);
  assert.equal(toMinorUnits('1.2345', 'KWD'), 1235);
});

test('rejects empty, negative, non-finite and unsafe prices', () => {
  for (const value of ['', '   ', '-1', 'NaN', 'Infinity', '999999999999999999999']) {
    assert.throws(() => toMinorUnits(value, 'IQD'));
  }
  assert.throws(() => fromMinorUnits(-1, 'USD'));
  assert.throws(() => currencyFractionDigits('NOT-A-CURRENCY'));
});

test('formats menu and platform prices from stored minor units', () => {
  assert.match(formatMenuPrice(1234, 'USD', 'en-US'), /12[.,]34/);
  assert.match(formatMenuPrice(1234, 'KWD', 'en-US'), /1[.,]234/);
  assert.doesNotThrow(() => formatCurrencyAmount(1234, 'IQD'));
  assert.doesNotThrow(() => formatCurrencyAmount(1234, 'USD'));
});
