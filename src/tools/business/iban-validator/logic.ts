import { mod97, mod97CheckDigits } from '@/engines/check-digits';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { countryOf, type BbanPart, type PartKind, type PartRole } from './countries';
import { s } from './strings';

export const MAX_LINES = 2000;

export type IbanProblem =
  | { kind: 'empty' }
  | { kind: 'badCharacter'; character: string }
  | { kind: 'tooShort' }
  | { kind: 'tooLong' }
  | { kind: 'noCountry' }
  | { kind: 'unknownCountry'; code: string }
  | { kind: 'wrongLength'; found: number; expected: number }
  | { kind: 'checkDigits'; expected: string }
  | { kind: 'bbanFormat'; role: PartRole };

export type IbanPart = { role: PartRole; value: string; ok: boolean };

export type IbanCheck = {
  /** What the person typed, trimmed. */
  input: string;
  /** Upper case, without spaces, hyphens, dots or an "IBAN" prefix. */
  iban: string;
  country: string;
  expectedLength: number | null;
  checkDigits: string;
  parts: IbanPart[] | null;
  problem: IbanProblem | null;
};

// Includes the invisible characters web pages and PDFs put inside numbers.
const SEPARATORS = /[\s\-._/​-‍⁠﻿]+/gu;

/** Removes separators people type and a leading "IBAN" label, and upper-cases. */
export function normalizeIban(text: string): string {
  let compact = text.replace(SEPARATORS, '').toUpperCase();
  if (compact.startsWith('IBAN:')) compact = compact.slice(5);
  else if (compact.startsWith('IBAN') && /^IBAN[A-Z]{2}\d/u.test(compact))
    compact = compact.slice(4);
  return compact;
}

function matchesKind(value: string, kind: PartKind): boolean {
  if (kind === 'n') return /^\d+$/u.test(value);
  if (kind === 'a') return /^[A-Z]+$/u.test(value);
  return /^[A-Z0-9]+$/u.test(value);
}

function splitParts(bban: string, layout: readonly BbanPart[]): IbanPart[] {
  const parts: IbanPart[] = [];
  let offset = 0;
  for (const part of layout) {
    const value = bban.slice(offset, offset + part.length);
    parts.push({ role: part.role, value, ok: matchesKind(value, part.kind) });
    offset += part.length;
  }
  return parts;
}

/** Checks one IBAN. Never throws: what is wrong is reported in `problem`. */
export function checkIban(text: string): IbanCheck {
  const input = text.trim();
  const iban = normalizeIban(input);
  const base: IbanCheck = {
    input,
    iban,
    country: iban.slice(0, 2),
    expectedLength: null,
    checkDigits: iban.slice(2, 4),
    parts: null,
    problem: null,
  };
  if (iban.length === 0) return { ...base, problem: { kind: 'empty' } };
  const bad = Array.from(iban).find((char) => !/[A-Z0-9]/u.test(char));
  if (bad !== undefined) return { ...base, problem: { kind: 'badCharacter', character: bad } };
  if (!/^[A-Z]{2}\d{2}/u.test(iban)) return { ...base, problem: { kind: 'noCountry' } };
  const country = countryOf(base.country);
  if (!country) return { ...base, problem: { kind: 'unknownCountry', code: base.country } };
  const withLength = { ...base, expectedLength: country.length };
  if (iban.length > 34) return { ...withLength, problem: { kind: 'tooLong' } };
  if (iban.length < 15) return { ...withLength, problem: { kind: 'tooShort' } };
  if (iban.length !== country.length)
    return {
      ...withLength,
      problem: { kind: 'wrongLength', found: iban.length, expected: country.length },
    };
  const bban = iban.slice(4);
  const parts = country.parts ? splitParts(bban, country.parts) : null;
  const withParts = { ...withLength, parts };
  if (mod97(bban + iban.slice(0, 4)) !== 1) {
    const expected = String(mod97CheckDigits(bban + base.country)).padStart(2, '0');
    return { ...withParts, problem: { kind: 'checkDigits', expected } };
  }
  const misfit = parts?.find((part) => !part.ok);
  if (misfit) return { ...withParts, problem: { kind: 'bbanFormat', role: misfit.role } };
  return withParts;
}

/** Groups of four, as IBANs are printed. */
export function printFormat(iban: string): string {
  return (iban.match(/.{1,4}/gu) ?? []).join(' ');
}

let regionNames: Intl.DisplayNames | null | undefined;

export function countryName(code: string): string {
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      regionNames = null;
    }
  }
  try {
    const name = regionNames?.of(code);
    if (name && name !== code) return name;
  } catch {
    // An invalid region code throws; fall through to the code itself.
  }
  return code;
}

export function roleLabel(role: PartRole): string {
  switch (role) {
    case 'bank':
      return s.roleBank;
    case 'branch':
      return s.roleBranch;
    case 'account':
      return s.roleAccount;
    case 'check':
      return s.roleCheck;
    case 'type':
      return s.roleType;
    default:
      return s.roleOther;
  }
}

export function describeProblem(check: IbanCheck): string {
  const problem = check.problem;
  if (!problem) return '';
  switch (problem.kind) {
    case 'empty':
      return s.reasonEmpty;
    case 'badCharacter':
      return s.reasonBadCharacter(problem.character);
    case 'tooShort':
      return s.reasonTooShort;
    case 'tooLong':
      return s.reasonTooLong;
    case 'noCountry':
      return s.reasonNoCountry;
    case 'unknownCountry':
      return s.reasonUnknownCountry(problem.code);
    case 'wrongLength':
      return s.reasonWrongLength(countryName(check.country), problem.found, problem.expected);
    case 'checkDigits':
      return s.reasonCheckDigits;
    case 'bbanFormat':
      return s.reasonBbanFormat(roleLabel(problem.role));
  }
}

function detail(check: IbanCheck): Readout {
  const valid = check.problem === null;
  const known = check.expectedLength !== null;
  const name = known ? countryName(check.country) : s.unknownCountryName(check.country);
  const rows: ReadoutRow[] = [];
  if (check.iban.length > 0 && check.problem?.kind !== 'badCharacter') {
    rows.push({ label: s.electronic, value: check.iban, mono: true, copy: valid });
    rows.push({ label: s.print, value: printFormat(check.iban), mono: true, copy: valid });
  }
  if (known) {
    rows.push({ label: s.country, value: `${name} (${check.country})` });
    rows.push({
      label: s.length,
      value: s.lengthOf(check.iban.length, check.expectedLength ?? 0),
      mono: true,
      tone: check.iban.length === check.expectedLength ? 'ok' : 'danger',
    });
  } else if (check.iban.length > 0) {
    rows.push({ label: s.length, value: s.lengthFound(check.iban.length), mono: true });
  }
  if (check.problem?.kind === 'checkDigits') {
    rows.push({
      label: s.checkDigits,
      value: s.checkDigitsWrong(check.checkDigits, check.problem.expected),
      mono: true,
      tone: 'danger',
    });
  } else if (check.problem === null || check.problem.kind === 'bbanFormat') {
    rows.push({ label: s.checkDigits, value: check.checkDigits, mono: true, tone: 'ok' });
  }

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.status, value: valid ? s.valid : s.invalid },
        ...(known ? [{ label: s.country, value: name }] : []),
      ],
    },
    { kind: 'rows', rows },
  ];
  const lengthRight = known && check.iban.length === check.expectedLength;
  if (lengthRight && check.parts) {
    sections.push({
      kind: 'rows',
      title: s.parts,
      rows: check.parts.map((part) => ({
        label: roleLabel(part.role),
        value: part.value,
        mono: true,
        copy: part.ok,
        ...(part.ok ? {} : { tone: 'danger' as const }),
      })),
    });
  } else if (lengthRight) {
    sections.push({
      kind: 'rows',
      rows: [{ label: s.nationalPart, value: check.iban.slice(4), mono: true, copy: true }],
    });
    sections.push({ kind: 'note', tone: 'info', text: s.noLayoutNote(name) });
  }
  if (valid) sections.push({ kind: 'note', tone: 'neutral', text: s.existsNote });
  return {
    summary: valid
      ? { tone: 'ok', text: s.validSummary(name) }
      : { tone: 'danger', text: s.invalidSummary(describeProblem(check)) },
    sections,
  };
}

function table(checks: IbanCheck[]): Readout {
  const validCount = checks.filter((check) => check.problem === null).length;
  return {
    summary: {
      tone: validCount === checks.length ? 'ok' : validCount === 0 ? 'danger' : 'warn',
      text: s.manySummary(validCount, checks.length),
    },
    sections: [
      {
        kind: 'table',
        title: s.results,
        columns: [s.columnIban, s.columnCountry, s.columnResult],
        rows: checks.map((check) => [
          check.problem === null ? printFormat(check.iban) : check.input,
          check.expectedLength !== null ? countryName(check.country) : check.country,
          check.problem === null ? s.ok : describeProblem(check),
        ]),
      },
      { kind: 'note', tone: 'neutral', text: s.existsNote },
    ],
  };
}

/** One IBAN gets a detailed readout; several (one per line) get a table. */
export function inspectIbans(text: string): Readout {
  const lines = text
    .split(/\r\n|\r|\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  if (lines.length <= 1) return detail(checkIban(lines[0] ?? ''));
  return table(lines.map(checkIban));
}
