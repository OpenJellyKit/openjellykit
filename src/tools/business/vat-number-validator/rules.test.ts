import { describe, expect, it } from 'vitest';
import { ruleFor, VAT_RULES } from './rules';

// Numbers used as valid examples by tax administrations and by independent
// validator test suites, one or more per country.
const KNOWN_VALID = [
  'ATU13585627',
  'BE0776091951',
  'BE0136695962',
  'BG175074752',
  'BG7523169263',
  'CY10259033P',
  'CZ46505334',
  'CZ7103192745',
  'CZ640903926',
  'DE136695976',
  'DK13585628',
  'EE100931558',
  'EE100594102',
  'EL094259216',
  'ESA13585625',
  'ESX2482300W',
  'ES54362315K',
  'FI20774740',
  'FR40303265045',
  'HR33392005961',
  'HU12892312',
  'IE6388047V',
  'IE8Z49289F',
  'IE3628739L',
  'IT00743110157',
  'LT119511515',
  'LT100001919017',
  'LU15027442',
  'LV40003521600',
  'MT12345634',
  'NL004495445B01',
  'PL8567346215',
  'PT501964843',
  'RO18547290',
  'SE123456789701',
  'SI50223054',
  'SK2022749619',
  'GB980780684',
  'XI980780684',
];

describe('VAT rules', () => {
  it('cover the 27 EU member states, the UK and Northern Ireland', () => {
    expect(Object.keys(VAT_RULES)).toHaveLength(29);
  });

  it.each(KNOWN_VALID)('accept %s', (number) => {
    const rule = ruleFor(number.slice(0, 2));
    const body = number.slice(2);
    expect(rule?.pattern.test(body)).toBe(true);
    expect(rule?.check(body)).toBe(true);
  });

  it.each(KNOWN_VALID)('reject %s with its check character changed', (number) => {
    const rule = ruleFor(number.slice(0, 2));
    // A Dutch number ends in a branch suffix (B01); its check digit is the ninth.
    const at = number.startsWith('NL') ? 10 : number.length - 1;
    const last = number.charAt(at);
    const replacement = /\d/u.test(last)
      ? String((Number(last) + 1) % 10)
      : last === 'A'
        ? 'B'
        : 'A';
    const changed = `${number.slice(0, at)}${replacement}${number.slice(at + 1)}`;
    const body = changed.slice(2);
    // Either the format no longer fits or the checksum fails.
    expect(rule?.pattern.test(body) === true && rule.check(body) === true).toBe(false);
  });

  it('match their example shapes', () => {
    for (const [code, rule] of Object.entries(VAT_RULES))
      expect(rule.pattern.test(rule.shape), code).toBe(true);
  });

  it('do not resolve inherited property names', () => {
    expect(ruleFor('__proto__')).toBeUndefined();
    expect(ruleFor('constructor')).toBeUndefined();
  });
});
