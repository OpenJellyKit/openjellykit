import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { branchReadout, buildBranchName, isValidBranchName, slugWords } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const name = (patch: Partial<Inputs>) => buildBranchName({ ...base, ...patch }).name;

describe('buildBranchName', () => {
  it('builds the sample', () => {
    expect(name({})).toBe('feature/PROJ-142-add-csv-export-to-the-reports-page');
  });

  it('applies every option', () => {
    expect(name({ type: 'bugfix', lowercase: true })).toBe(
      'bugfix/proj-142-add-csv-export-to-the-reports-page',
    );
    expect(name({ type: 'none', separator: '_' })).toBe(
      'PROJ-142_add_csv_export_to_the_reports_page',
    );
    expect(name({ ticket: '', description: 'Fix login' })).toBe('feature/fix-login');
    expect(name({ ticket: '#873', description: '' })).toBe('feature/873');
    expect(name({ ticket: 'abc 12', description: 'x' })).toBe('feature/abc-12-x');
  });

  it('folds accents and special Latin letters', () => {
    expect(name({ ticket: '', description: 'Crème brûlée für Straße, Łódź & Ærø' })).toBe(
      'feature/creme-brulee-fur-strasse-lodz-aero',
    );
  });

  it('leaves out other scripts and emoji, and says so', () => {
    const branch = buildBranchName({
      ...base,
      ticket: 'T-1',
      description: 'Добавить 日本語 🚀 export',
    });
    expect(branch.name).toBe('feature/T-1-export');
    expect(branch.dropped).toBe(true);
    expect(buildBranchName(base).dropped).toBe(false);
    expect(() => name({ ticket: '', description: 'только кириллица' })).toThrow(
      'Nothing in the ticket ID or description can go in a branch name. Use Latin letters or digits.',
    );
  });

  it('shortens the description at a word boundary and keeps the ticket', () => {
    const branch = buildBranchName({ ...base, maxLength: 30 });
    expect(branch.name).toBe('feature/PROJ-142-add-csv');
    expect(branch.name.length).toBeLessThanOrEqual(30);
    expect(branch.shortened).toEqual({ from: 34, to: 7 });
  });

  it('cuts a single long word when no whole word fits', () => {
    expect(
      name({ type: 'none', ticket: '', description: 'supercalifragilistic', maxLength: 10 }),
    ).toBe('supercalif');
  });

  it('refuses empty input and a length too short for the prefix and ticket', () => {
    expect(() => name({ ticket: ' ', description: '  ' })).toThrow(
      'Enter a ticket ID or a description.',
    );
    expect(() => name({ ticket: 'PROJ-14200000', maxLength: 10 })).toThrow(ToolError);
    expect(() => name({ ticket: 'PROJ-142', maxLength: 17 })).toThrow(
      'The maximum length is too short for the prefix and ticket ID. Allow at least 18 characters.',
    );
    expect(name({ ticket: 'PROJ-142', maxLength: 18 })).toBe('feature/PROJ-142-a');
  });

  it('always produces a valid git branch name within the limit', () => {
    const hostile = [
      '../../etc/passwd',
      '-rf --force',
      'name.lock',
      'a@{b}',
      '~^:?*[\\',
      ' leading and trailing ',
      '__proto__',
      '.hidden.',
    ];
    for (const description of hostile) {
      for (const type of ['feature', 'none'] as const) {
        for (const maxLength of [15, 25, 200]) {
          const branch = buildBranchName({ ...base, type, ticket: 'X-1', description, maxLength });
          expect(isValidBranchName(branch.name), branch.name).toBe(true);
          expect(branch.name.length).toBeLessThanOrEqual(maxLength);
        }
      }
    }
  });

  it('handles a very long description', () => {
    const branch = buildBranchName({
      ...base,
      description: 'word '.repeat(10_000),
      maxLength: 200,
    });
    expect(branch.name.length).toBeLessThanOrEqual(200);
    expect(branch.name.endsWith('-word')).toBe(true);
  });
});

describe('isValidBranchName', () => {
  it('follows git check-ref-format', () => {
    for (const ok of ['main', 'feature/x', 'a-b_c', 'release/1.2'])
      expect(isValidBranchName(ok)).toBe(true);
    for (const bad of [
      '',
      '-x',
      'a..b',
      'a b',
      'x.lock',
      'a/.b',
      'a/',
      'a.',
      'a@{1}',
      'a//b',
      '@',
      'a~1',
    ])
      expect(isValidBranchName(bad), bad).toBe(false);
  });
});

describe('slugWords', () => {
  it('splits on anything that is not a Latin letter or digit', () => {
    expect(slugWords('Hello, World! 2024')).toEqual({
      words: ['Hello', 'World', '2024'],
      dropped: false,
    });
    expect(slugWords('')).toEqual({ words: [], dropped: false });
  });
});

describe('branchReadout', () => {
  it('offers the name and the git commands', () => {
    const readout = branchReadout({ ...base, ticket: '', description: 'fix it' });
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      'feature/fix-it',
      'git switch -c feature/fix-it',
      'git push -u origin feature/fix-it',
    ]);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(false);
  });

  it('notes shortening and dropped characters', () => {
    const readout = branchReadout({
      ...base,
      description: 'añadir 日本 export of many reports',
      maxLength: 30,
    });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes).toHaveLength(2);
  });
});
