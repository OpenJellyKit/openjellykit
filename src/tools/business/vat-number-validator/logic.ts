import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, Tone } from '@/lib/readout';
import { ruleFor } from './rules';
import { s } from './strings';

export const MAX_LINES = 2000;

export type VatStatus =
  | 'valid'
  | 'noChecksum'
  | 'badChecksum'
  | 'badFormat'
  | 'unknownCountry'
  | 'noCountry'
  | 'badCharacter'
  | 'empty';

export type VatCheck = {
  input: string;
  /** Country prefix as checked: GR is read as EL. */
  country: string;
  /** The number after the prefix, without separators. */
  body: string;
  status: VatStatus;
  /** For `badCharacter`: the first character that cannot appear. */
  character?: string;
  /** Things worth saying about how the input was read. */
  notes: ('belgiumPadded' | 'greecePrefix' | 'ukPrefix')[];
};

// Includes the invisible characters web pages and PDFs put inside numbers.
const SEPARATORS = /[\s\-._/,:​-‍⁠﻿]+/gu;

export function normalizeVat(text: string): string {
  let compact = text.replace(SEPARATORS, '').toUpperCase();
  if (compact.startsWith('VAT')) compact = compact.slice(3);
  return compact;
}

export function checkVat(text: string): VatCheck {
  const input = text.trim();
  const compact = normalizeVat(input);
  const notes: VatCheck['notes'] = [];
  const result = (status: VatStatus, country = '', body = compact): VatCheck => ({
    input,
    country,
    body,
    status,
    notes,
  });
  if (compact.length === 0) return result('empty');
  const bad = Array.from(compact).find((char) => !/[A-Z0-9+*]/u.test(char));
  if (bad !== undefined) return { ...result('badCharacter'), character: bad };
  if (!/^[A-Z]{2}/u.test(compact)) return result('noCountry');
  let country = compact.slice(0, 2);
  let body = compact.slice(2);
  if (country === 'GR') {
    country = 'EL';
    notes.push('greecePrefix');
  }
  if (country === 'UK') {
    notes.push('ukPrefix');
    return result('unknownCountry', country, body);
  }
  const rule = ruleFor(country);
  if (!rule) return result('unknownCountry', country, body);
  if (country === 'BE' && /^\d{9}$/u.test(body)) {
    body = `0${body}`;
    notes.push('belgiumPadded');
  }
  if (!rule.pattern.test(body)) return result('badFormat', country, body);
  const outcome = rule.check(body);
  return result(outcome === null ? 'noChecksum' : outcome ? 'valid' : 'badChecksum', country, body);
}

let regionNames: Intl.DisplayNames | null | undefined;

export function countryName(code: string): string {
  if (code === 'XI') return s.northernIreland;
  const region = code === 'EL' ? 'GR' : code;
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      regionNames = null;
    }
  }
  try {
    const name = regionNames?.of(region);
    if (name && name !== region) return name;
  } catch {
    // An invalid region code throws; fall back to the code.
  }
  return code;
}

function summaryOf(check: VatCheck): { tone: Tone; text: string } {
  const name = countryName(check.country);
  switch (check.status) {
    case 'valid':
      return { tone: 'ok', text: s.validSummary(name) };
    case 'noChecksum':
      return { tone: 'ok', text: s.noChecksumSummary(name) };
    case 'badChecksum':
      return { tone: 'danger', text: s.badChecksumSummary(name) };
    case 'badFormat':
      return {
        tone: 'danger',
        text: s.badFormatSummary(name, `${check.country}${ruleFor(check.country)?.shape ?? ''}`),
      };
    case 'unknownCountry':
      return {
        tone: 'danger',
        text: check.notes.includes('ukPrefix')
          ? s.ukPrefixSummary
          : s.unknownCountrySummary(check.country),
      };
    case 'noCountry':
      return { tone: 'danger', text: s.noCountrySummary };
    case 'badCharacter':
      return { tone: 'danger', text: s.badCharacterSummary(check.character ?? '') };
    case 'empty':
      return { tone: 'danger', text: s.emptySummary };
  }
}

function verdictOf(status: VatStatus): string {
  switch (status) {
    case 'valid':
      return s.verdictValid;
    case 'noChecksum':
      return s.verdictNoChecksum;
    case 'badChecksum':
      return s.verdictBadChecksum;
    case 'badFormat':
      return s.verdictBadFormat;
    default:
      return s.verdictUnknown;
  }
}

function passes(status: VatStatus): boolean {
  return status === 'valid' || status === 'noChecksum';
}

function detail(check: VatCheck): Readout {
  const rule = ruleFor(check.country);
  const known = rule !== undefined;
  const rows: ReadoutRow[] = [];
  if (known) {
    rows.push({
      label: s.number,
      value: `${check.country}${check.body}`,
      mono: true,
      copy: passes(check.status),
    });
    rows.push({ label: s.country, value: `${countryName(check.country)} (${check.country})` });
    rows.push({ label: s.expectedShape, value: `${check.country}${rule.shape}`, mono: true });
  }
  if (check.status === 'valid' || check.status === 'badChecksum' || check.status === 'noChecksum')
    rows.push({
      label: s.checkDigit,
      value:
        check.status === 'valid'
          ? s.checkPassed
          : check.status === 'badChecksum'
            ? s.checkFailed
            : s.checkNone,
      tone: check.status === 'badChecksum' ? 'danger' : check.status === 'valid' ? 'ok' : 'neutral',
    });
  const notes = check.notes
    .filter((note) => note !== 'ukPrefix')
    .map((note) => ({
      kind: 'note' as const,
      tone: 'info' as const,
      text: note === 'belgiumPadded' ? s.belgiumPadded : s.greecePrefix,
    }));
  return {
    summary: summaryOf(check),
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.status, value: verdictOf(check.status) },
          ...(known ? [{ label: s.country, value: countryName(check.country) }] : []),
        ],
      },
      ...(rows.length > 0 ? [{ kind: 'rows' as const, rows }] : []),
      ...notes,
      { kind: 'note', tone: 'neutral', text: s.registrationNote },
    ],
  };
}

function table(checks: VatCheck[]): Readout {
  const passed = checks.filter((check) => passes(check.status)).length;
  return {
    summary: {
      tone: passed === checks.length ? 'ok' : passed === 0 ? 'danger' : 'warn',
      text: s.manySummary(passed, checks.length),
    },
    sections: [
      {
        kind: 'table',
        title: s.results,
        columns: [s.columnNumber, s.columnCountry, s.columnResult],
        rows: checks.map((check) => [
          check.input,
          ruleFor(check.country) ? countryName(check.country) : check.country,
          verdictOf(check.status),
        ]),
      },
      { kind: 'note', tone: 'neutral', text: s.registrationNote },
    ],
  };
}

/** One number gets a detailed readout; several (one per line) get a table. */
export function inspectVatNumbers(text: string): Readout {
  const lines = text
    .split(/\r\n|\r|\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  if (lines.length <= 1) return detail(checkVat(lines[0] ?? ''));
  return table(lines.map(checkVat));
}
