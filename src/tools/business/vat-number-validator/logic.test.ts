import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { checkVat, countryName, inspectVatNumbers, MAX_LINES, normalizeVat } from './logic';
import { s } from './strings';

describe('normalizeVat', () => {
  it('removes separators and a VAT label, and upper-cases', () => {
    expect(normalizeVat(' de 136.695-976 ')).toBe('DE136695976');
    expect(normalizeVat('VAT: GB 980 7806 84')).toBe('GB980780684');
    expect(normalizeVat('nl004495445b01')).toBe('NL004495445B01');
  });

  it('drops invisible characters that come along when a number is copied from a web page', () => {
    expect(normalizeVat('\uFEFFDE\u200B136695976\u2060')).toBe('DE136695976');
  });
});

describe('checkVat', () => {
  it('passes a valid number', () => {
    expect(checkVat('DE136695976')).toMatchObject({ country: 'DE', status: 'valid' });
  });

  it('flags a wrong check digit', () => {
    expect(checkVat('DE136695977').status).toBe('badChecksum');
    expect(checkVat('IT00743110158').status).toBe('badChecksum');
  });

  it('flags a wrong format', () => {
    expect(checkVat('DE12345678').status).toBe('badFormat');
    expect(checkVat('ATU1234567').status).toBe('badFormat');
    expect(checkVat('NL004495445').status).toBe('badFormat');
  });

  it('reads GR as EL and says so', () => {
    expect(checkVat('GR094259216')).toMatchObject({
      country: 'EL',
      status: 'valid',
      notes: ['greecePrefix'],
    });
  });

  it('reads an old nine-digit Belgian number with a leading zero', () => {
    expect(checkVat('BE776091951')).toMatchObject({
      body: '0776091951',
      status: 'valid',
      notes: ['belgiumPadded'],
    });
  });

  it('explains UK as a prefix', () => {
    expect(checkVat('UK980780684')).toMatchObject({
      status: 'unknownCountry',
      notes: ['ukPrefix'],
    });
  });

  it('reports formats with no check digit as such', () => {
    expect(checkVat('GBGD001').status).toBe('noChecksum');
    expect(checkVat('GBHA599').status).toBe('noChecksum');
    expect(checkVat('FRK7399859412').status).toBe('noChecksum');
    expect(checkVat('LV01017512345').status).toBe('noChecksum');
  });

  it('refuses government department numbers out of range', () => {
    expect(checkVat('GBGD500').status).toBe('badFormat');
    expect(checkVat('GBHA499').status).toBe('badFormat');
  });

  it('reports missing, unknown and empty prefixes', () => {
    expect(checkVat('136695976').status).toBe('noCountry');
    expect(checkVat('US136695976').status).toBe('unknownCountry');
    expect(checkVat('').status).toBe('empty');
    expect(checkVat('   ').status).toBe('empty');
  });

  it('reports characters a VAT number cannot hold', () => {
    expect(checkVat('DE13669597é')).toMatchObject({ status: 'badCharacter', character: 'É' });
    expect(checkVat('DE1366959😀')).toMatchObject({ status: 'badCharacter', character: '😀' });
  });

  it('does not resolve inherited property names as countries', () => {
    expect(checkVat('__proto__123').status).toBe('unknownCountry');
    expect(checkVat('TO123456789').status).toBe('unknownCountry');
  });

  it('copes with a very long number', () => {
    expect(checkVat(`DE${'1'.repeat(10_000)}`).status).toBe('badFormat');
  });
});

describe('countryName', () => {
  it('names EL as Greece and XI as Northern Ireland', () => {
    expect(countryName('EL')).toBe('Greece');
    expect(countryName('XI')).toBe(s.northernIreland);
    expect(countryName('DE')).toBe('Germany');
  });
});

describe('inspectVatNumbers', () => {
  it('gives one number a detailed readout', () => {
    const readout = inspectVatNumbers('FR40303265045');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.validSummary('France') });
    expect(JSON.stringify(readout.sections)).toContain('FR12345678901');
  });

  it('explains every failure in its summary', () => {
    expect(inspectVatNumbers('PL8567346216').summary).toEqual({
      tone: 'danger',
      text: s.badChecksumSummary('Poland'),
    });
    expect(inspectVatNumbers('ATU123').summary?.text).toBe(
      s.badFormatSummary('Austria', 'ATU12345678'),
    );
    expect(inspectVatNumbers('UK980780684').summary?.text).toBe(s.ukPrefixSummary);
    expect(inspectVatNumbers('').summary?.text).toBe(s.emptySummary);
    expect(inspectVatNumbers('12345').summary?.text).toBe(s.noCountrySummary);
  });

  it('gives several numbers a table', () => {
    const readout = inspectVatNumbers(s.sample);
    expect(readout.summary).toEqual({ tone: 'warn', text: s.manySummary(4, 5) });
  });

  it('refuses too many lines', () => {
    const text = Array.from({ length: MAX_LINES + 1 }, () => 'DE136695976').join('\n');
    expect(() => inspectVatNumbers(text)).toThrow(ToolError);
    expect(() => inspectVatNumbers(text)).toThrow(s.tooManyLines(MAX_LINES));
  });
});
