import { describe, expect, it } from 'vitest';
import {
  composeTitle,
  DESCRIPTION_LENGTH,
  descriptionProblem,
  TITLE_LENGTH,
  titleProblem,
} from './page-copy';

describe('composeTitle', () => {
  it('keeps the plain form when it already fits', () => {
    expect(composeTitle('JSON Formatter & Validator', 'Site', ['Developer Tools'])).toBe(
      'JSON Formatter & Validator · Site',
    );
  });

  it('puts the first descriptor that fits between a short title and the site name', () => {
    expect(composeTitle('Crop PDF', 'Jellybean', ['PDF Tools'])).toBe(
      'Crop PDF · PDF Tools · Jellybean',
    );
    // The first descriptor is still too short, so the second one is used.
    expect(composeTitle('Hex', 'Site', ['Tools', 'Developer Tools and Encoders'])).toBe(
      'Hex · Developer Tools and Encoders · Site',
    );
  });

  it('leaves the site name off a title that would be too long with it', () => {
    const long = 'Convert Spreadsheet Rows Into Well-Formed XML Documents';
    expect(`${long} · Jellybean`.length).toBeGreaterThan(TITLE_LENGTH.max);
    expect(composeTitle(long, 'Jellybean', ['Data Tools'])).toBe(long);
  });

  it('adapts to the configured site name, whatever its length', () => {
    const name = 'A Considerably Longer Site Name';
    expect(composeTitle('Merge PDF', name, ['PDF Tools'])).toBe(`Merge PDF · ${name}`);
    expect(composeTitle('Merge PDF', 'X', ['PDF Tools', 'PDF and Document Tools'])).toBe(
      'Merge PDF · PDF and Document Tools · X',
    );
  });

  it('returns the plain form when nothing fits, for validation to report', () => {
    expect(composeTitle('Hex', 'S')).toBe('Hex · S');
    expect(titleProblem(composeTitle('Hex', 'S'))).toMatch(/is 7 characters/);
  });
});

describe('length rules', () => {
  it('accepts titles of 30 to 65 characters, inclusive', () => {
    expect(titleProblem('x'.repeat(TITLE_LENGTH.min - 1))).toMatch(/29 characters.*30 to 65/);
    expect(titleProblem('x'.repeat(TITLE_LENGTH.min))).toBeNull();
    expect(titleProblem('x'.repeat(TITLE_LENGTH.max))).toBeNull();
    expect(titleProblem('x'.repeat(TITLE_LENGTH.max + 1))).toMatch(/66 characters/);
  });

  it('counts a middle dot and curly quotes as one character each, as search engines do', () => {
    expect(titleProblem(`${'x'.repeat(27)} ’·`)).toBeNull();
    expect(titleProblem(`${'x'.repeat(26)} ’·`)).toMatch(/29 characters/);
  });

  it('accepts descriptions of 100 to 160 characters, inclusive, ignoring outer spaces', () => {
    expect(descriptionProblem('x'.repeat(DESCRIPTION_LENGTH.min - 1))).toMatch(
      /99 characters.*Say more/,
    );
    expect(descriptionProblem(`  ${'x'.repeat(DESCRIPTION_LENGTH.min)}  `)).toBeNull();
    expect(descriptionProblem('x'.repeat(DESCRIPTION_LENGTH.max))).toBeNull();
    expect(descriptionProblem('x'.repeat(DESCRIPTION_LENGTH.max + 1))).toMatch(
      /161 characters.*Cut it down/,
    );
  });
});
