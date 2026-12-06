import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { IBAN_COUNTRIES } from './countries';
import { checkIban, inspectIbans, MAX_LINES, normalizeIban, printFormat } from './logic';
import { s } from './strings';

// Example IBANs published by banks and standards bodies, each independently valid.
const KNOWN_VALID = [
  'GB82 WEST 1234 5698 7654 32',
  'DE89 3704 0044 0532 0130 00',
  'FR14 2004 1010 0505 0001 3M02 606',
  'FR76 3000 6000 0112 3456 7890 189',
  'NL91 ABNA 0417 1643 00',
  'BE68 5390 0754 7034',
  'CH93 0076 2011 6238 5295 7',
  'ES91 2100 0418 4502 0005 1332',
  'IT60 X054 2811 1010 0000 0123 456',
  'AT61 1904 3002 3457 3201',
  'PL61 1090 1014 0000 0712 1981 2874',
  'NO93 8601 1117 947',
  'SE45 5000 0000 0583 9825 7466',
  'DK50 0040 0440 1162 43',
  'FI21 1234 5600 0007 85',
  'PT50 0002 0123 1234 5678 9015 4',
  'LU28 0019 4006 4475 0000',
  'IE29 AIBK 9311 5212 3456 78',
  'MT84 MALT 0110 0001 2345 MTLC AST0 01S',
  'SA03 8000 0000 6080 1016 7519',
];

describe('country table', () => {
  it('lists layouts that add up to the country length', () => {
    for (const [code, country] of Object.entries(IBAN_COUNTRIES)) {
      expect(code).toMatch(/^[A-Z]{2}$/u);
      expect(country.length).toBeGreaterThanOrEqual(15);
      expect(country.length).toBeLessThanOrEqual(34);
      if (country.parts) {
        const sum = country.parts.reduce((total, part) => total + part.length, 0);
        expect(sum, code).toBe(country.length - 4);
      }
    }
  });
});

describe('normalizeIban', () => {
  it('removes spaces, hyphens and an IBAN label, and upper-cases', () => {
    expect(normalizeIban(' gb82-west 1234.5698 7654 32 ')).toBe('GB82WEST12345698765432');
    expect(normalizeIban('IBAN: DE89 3704 0044 0532 0130 00')).toBe('DE89370400440532013000');
    expect(normalizeIban('IBAN DE89370400440532013000')).toBe('DE89370400440532013000');
    // Copied from web pages: zero-width spaces and joiners, word joiner, byte order mark.
    expect(normalizeIban('﻿GB82​WEST‌1234‍5698⁠7654 32')).toBe('GB82WEST12345698765432');
    expect(normalizeIban(' NL91 ABNA0417164300')).toBe('NL91ABNA0417164300');
  });
});

describe('checkIban', () => {
  it.each(KNOWN_VALID)('accepts %s', (iban) => {
    expect(checkIban(iban).problem).toBeNull();
  });

  it('splits a German IBAN into bank code and account', () => {
    const check = checkIban('DE89370400440532013000');
    expect(check.parts).toEqual([
      { role: 'bank', value: '37040044', ok: true },
      { role: 'account', value: '0532013000', ok: true },
    ]);
  });

  it('splits a British IBAN into bank, sort code and account', () => {
    const parts = checkIban('GB82WEST12345698765432').parts?.map((part) => part.value);
    expect(parts).toEqual(['WEST', '123456', '98765432']);
  });

  it('catches a single mistyped digit and says which check digits fit', () => {
    const check = checkIban('GB82 WEST 1234 5698 7654 33');
    expect(check.problem?.kind).toBe('checkDigits');
    // Recomputing gives the digits the altered number would need.
    const fixed = checkIban(
      `GB${check.problem?.kind === 'checkDigits' ? check.problem.expected : ''}WEST12345698765433`,
    );
    expect(fixed.problem).toBeNull();
  });

  it('catches two swapped digits', () => {
    expect(checkIban('DE89370400440532013000'.replace('0532', '5032')).problem?.kind).toBe(
      'checkDigits',
    );
  });

  it('reports a wrong length with both figures', () => {
    expect(checkIban('DE89 3704 0044 0532 0130 0').problem).toEqual({
      kind: 'wrongLength',
      found: 21,
      expected: 22,
    });
  });

  it('reports an unknown country', () => {
    expect(checkIban('US12 3456 7890 1234 5678').problem).toEqual({
      kind: 'unknownCountry',
      code: 'US',
    });
  });

  it('reports characters an IBAN cannot hold', () => {
    expect(checkIban('DE89 3704 0044 0532 0130 0é').problem).toEqual({
      kind: 'badCharacter',
      character: 'É',
    });
    expect(checkIban('GB82WEST1234569876543😀').problem).toEqual({
      kind: 'badCharacter',
      character: '😀',
    });
  });

  it('reports a missing country code, too short, too long and empty', () => {
    expect(checkIban('1234567890123456').problem?.kind).toBe('noCountry');
    expect(checkIban('GB82WEST').problem?.kind).toBe('tooShort');
    expect(checkIban(`GB82${'1'.repeat(40)}`).problem?.kind).toBe('tooLong');
    expect(checkIban('   ').problem?.kind).toBe('empty');
  });

  it('refuses letters where a country uses only digits, even with correct check digits', () => {
    // A German BBAN with a letter, and check digits computed to make MOD 97 pass.
    const bban = '37040044053201300A';
    const remainder = BigInt(`${bban.replace('A', '10')}131400`) % 97n;
    const digits = String(98n - remainder).padStart(2, '0');
    const check = checkIban(`DE${digits}${bban}`);
    expect(check.problem).toEqual({ kind: 'bbanFormat', role: 'account' });
  });

  it('knows Honduras, a recent registry member', () => {
    // The registry's own Honduran example.
    const check = checkIban('HN88 CABF 0000 0000 0002 5000 5469');
    expect(check.problem).toBeNull();
    expect(check.parts?.map((part) => part.value)).toEqual(['CABF', '00000000000250005469']);
  });

  it('does not treat __proto__ as a country', () => {
    expect(checkIban('__proto__').problem?.kind).toBe('noCountry');
    expect(checkIban('TO12345678901234567').problem?.kind).toBe('unknownCountry');
  });
});

describe('printFormat', () => {
  it('groups by four', () => {
    expect(printFormat('GB82WEST12345698765432')).toBe('GB82 WEST 1234 5698 7654 32');
    expect(printFormat('')).toBe('');
  });
});

describe('inspectIbans', () => {
  it('gives one IBAN a detailed readout', () => {
    const readout = inspectIbans('DE89 3704 0044 0532 0130 00');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.validSummary('Germany') });
    const values = JSON.stringify(readout.sections);
    expect(values).toContain('37040044');
    expect(values).toContain(s.roleBank);
  });

  it('says why an IBAN fails', () => {
    const readout = inspectIbans('DE89 3704 0044 0532 0130 01');
    expect(readout.summary?.tone).toBe('danger');
    expect(readout.summary?.text).toBe(s.invalidSummary(s.reasonCheckDigits));
  });

  it('gives several IBANs a table', () => {
    const readout = inspectIbans('GB82WEST12345698765432\n\nGB82WEST12345698765433\n');
    expect(readout.summary).toEqual({ tone: 'warn', text: s.manySummary(1, 2) });
    const tableSection = readout.sections.find((section) => section.kind === 'table');
    expect(tableSection?.kind === 'table' && tableSection.rows.length).toBe(2);
  });

  it('notes countries whose national part is not broken down', () => {
    // Check digits computed for a Brazilian-length number.
    const bban = '00360305000010009795493P1';
    const digits = String(98 - Number(BigInt(`${bban.replace('P', '25')}112700`) % 97n)).padStart(
      2,
      '0',
    );
    const readout = inspectIbans(`BR${digits}${bban}`);
    expect(readout.summary?.tone).toBe('ok');
    expect(JSON.stringify(readout.sections)).toContain(s.noLayoutNote('Brazil'));
  });

  it('handles empty input', () => {
    expect(inspectIbans('').summary?.text).toBe(s.invalidSummary(s.reasonEmpty));
  });

  it('refuses more lines than it checks at once', () => {
    const text = Array.from({ length: MAX_LINES + 1 }, () => 'GB82WEST12345698765432').join('\n');
    expect(() => inspectIbans(text)).toThrow(ToolError);
    expect(() => inspectIbans(text)).toThrow(s.tooManyLines(MAX_LINES));
  });

  it('checks the maximum number of lines quickly', () => {
    const text = Array.from({ length: MAX_LINES }, () => 'GB82WEST12345698765432').join('\n');
    const started = performance.now();
    expect(inspectIbans(text).summary?.tone).toBe('ok');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
