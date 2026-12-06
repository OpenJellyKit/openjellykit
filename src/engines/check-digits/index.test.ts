import { describe, expect, it } from 'vitest';
import {
  alphanumericValue,
  luhnValid,
  mod11_10CheckDigit,
  mod11_10Valid,
  mod97,
  mod97CheckDigits,
  weightedSum,
} from './index';

describe('alphanumericValue', () => {
  it('maps digits and capital letters', () => {
    expect(alphanumericValue('0')).toBe(0);
    expect(alphanumericValue('9')).toBe(9);
    expect(alphanumericValue('A')).toBe(10);
    expect(alphanumericValue('Z')).toBe(35);
  });
  it('rejects anything else', () => {
    expect(alphanumericValue('a')).toBe(-1);
    expect(alphanumericValue(' ')).toBe(-1);
    expect(alphanumericValue('É')).toBe(-1);
  });
});

describe('mod97', () => {
  it('matches BigInt arithmetic on long numbers', () => {
    const text = '3214282912345698765432161182';
    expect(mod97(text)).toBe(Number(BigInt(text) % 97n));
  });
  it('treats letters as two digits', () => {
    // The ISO 13616 worked example: GB82WEST12345698765432 rearranged.
    expect(mod97('WEST12345698765432GB82')).toBe(1);
  });
  it('refuses empty and foreign characters', () => {
    expect(mod97('')).toBe(-1);
    expect(mod97('12a')).toBe(-1);
    expect(mod97('12 3')).toBe(-1);
    expect(mod97('١٢٣')).toBe(-1);
  });
  it('handles a very long input without losing precision', () => {
    const text = '9'.repeat(5000);
    expect(mod97(text)).toBe(Number(BigInt(text) % 97n));
  });
});

describe('mod97CheckDigits', () => {
  it('computes IBAN check digits', () => {
    // BBAN + country code: DE 37040044 0532013000 → DE89.
    expect(mod97CheckDigits('370400440532013000DE')).toBe(89);
    expect(mod97CheckDigits('WEST12345698765432GB')).toBe(82);
  });
  it('returns -1 for bad input', () => {
    expect(mod97CheckDigits('x')).toBe(-1);
  });
});

describe('ISO 7064 MOD 11,10', () => {
  it('validates a known German VAT number body', () => {
    expect(mod11_10Valid('136695976')).toBe(true);
    expect(mod11_10Valid('136695977')).toBe(false);
  });
  it('validates a known Croatian OIB', () => {
    expect(mod11_10Valid('33392005961')).toBe(true);
    expect(mod11_10CheckDigit('3339200596')).toBe(1);
  });
  it('refuses non-digits and too-short input', () => {
    expect(mod11_10CheckDigit('12a')).toBe(-1);
    expect(mod11_10Valid('1')).toBe(false);
    expect(mod11_10Valid('')).toBe(false);
  });
});

describe('luhnValid', () => {
  it('accepts known Luhn numbers', () => {
    expect(luhnValid('79927398713')).toBe(true);
    expect(luhnValid('4111111111111111')).toBe(true);
  });
  it('rejects a changed digit and a transposition', () => {
    expect(luhnValid('79927398710')).toBe(false);
    expect(luhnValid('79927398731')).toBe(false);
  });
  it('rejects non-digits and single digits', () => {
    expect(luhnValid('0')).toBe(false);
    expect(luhnValid('7992-7398713')).toBe(false);
    expect(luhnValid('')).toBe(false);
  });
});

describe('weightedSum', () => {
  it('multiplies by position', () => {
    expect(weightedSum('123', [3, 2, 1])).toBe(3 + 4 + 3);
    expect(weightedSum('1234', [1, 1])).toBe(3);
  });
  it('returns -1 when too short or not digits', () => {
    expect(weightedSum('12', [1, 2, 3])).toBe(-1);
    expect(weightedSum('1x3', [1, 1, 1])).toBe(-1);
  });
});
