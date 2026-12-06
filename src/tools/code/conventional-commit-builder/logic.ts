import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import type { Inputs } from './options';
import { s } from './strings';

export const WRAP_WIDTH = 72;
export const HEADER_ADVISORY = 72;

export type Footer = { token: string; separator: ': ' | ' #'; value: string };
export type Impact = 'major' | 'minor' | 'patch' | 'none';

export type Commit = {
  header: string;
  body: string;
  footers: Footer[];
  message: string;
  breaking: boolean;
  impact: Impact;
  advice: string[];
};

const FOOTER_LINE = /^(BREAKING CHANGE|BREAKING-CHANGE|[A-Za-z][A-Za-z0-9-]*)(: | #)(.*)$/;
const LIST_MARKER = /^(\s*(?:[-*+]|\d+[.)])\s+)/;

/** Splits footer text into footers. Indented lines continue the footer above them. */
export function parseFooters(text: string): Footer[] {
  const footers: Footer[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, index) => {
    const line = raw.replace(/\s+$/, '');
    if (line.trim() === '') return;
    if (/^\s/.test(line)) {
      const previous = footers.at(-1);
      if (!previous) throw new ToolError(s.continuationFirst);
      previous.value += `\n${line.trim()}`;
      return;
    }
    const match = FOOTER_LINE.exec(line);
    const value = match?.[3]?.trim() ?? '';
    if (!match || value === '') {
      throw new ToolError(s.badFooter(index + 1, line), { detail: s.footerTokenHint });
    }
    footers.push({ token: match[1] ?? '', separator: match[2] === ' #' ? ' #' : ': ', value });
  });
  return footers;
}

function lengthOf(text: string): number {
  return Array.from(text).length;
}

function wrapLine(line: string, width: number): string[] {
  if (lengthOf(line) <= width || /^(\t| {4})/.test(line)) return [line];
  const marker = LIST_MARKER.exec(line)?.[1] ?? '';
  const indent = ' '.repeat(lengthOf(marker));
  const words = line.slice(marker.length).split(/ +/).filter(Boolean);
  const out: string[] = [];
  let current = marker;
  let currentHasWord = false;
  for (const word of words) {
    const candidate = currentHasWord ? `${current} ${word}` : `${current}${word}`;
    if (currentHasWord && lengthOf(candidate) > width) {
      out.push(current);
      current = `${indent}${word}`;
    } else {
      current = candidate;
    }
    currentHasWord = true;
  }
  out.push(current);
  return out;
}

/**
 * Wraps prose at `width` code points, keeping the person's own line breaks.
 * Indented lines (code) are left alone, a word longer than the width (a URL)
 * is never split, and the lines of a list item line up under its text.
 */
export function wrapText(text: string, width = WRAP_WIDTH): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => wrapLine(line.replace(/\s+$/, ''), width))
    .join('\n');
}

/** Quotes a value for a POSIX shell. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function buildCommit(inputs: Inputs): Commit {
  const description = inputs.description.replace(/\s+/g, ' ').trim();
  if (description === '') throw new ToolError(s.needDescription);
  const scope = inputs.scope.trim();
  if (/[():\r\n]/.test(scope)) throw new ToolError(s.badScope);

  const footers = parseFooters(inputs.footers);
  const breakingNote = inputs.breaking ? inputs.breakingNote.trim() : '';
  if (breakingNote !== '') {
    footers.unshift({ token: 'BREAKING CHANGE', separator: ': ', value: breakingNote });
  }
  const breaking =
    inputs.breaking ||
    footers.some(
      (footer) => footer.token === 'BREAKING CHANGE' || footer.token === 'BREAKING-CHANGE',
    );

  const header = code`${inputs.type}${scope ? code`(${scope})` : ''}${inputs.breaking ? '!' : ''}: ${description}`;
  const rawBody = inputs.body.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  const body = inputs.wrapBody ? wrapText(rawBody) : rawBody;
  const footerText = footers
    .map((footer) => `${footer.token}${footer.separator}${footer.value}`)
    .join('\n');
  const message = [header, body, footerText].filter((part) => part !== '').join('\n\n');

  const advice: string[] = [];
  const headerLength = charCount(header);
  if (headerLength > HEADER_ADVISORY) advice.push(s.headerTooLong(headerLength));
  if (description.endsWith('.')) advice.push(s.endsWithPeriod);
  if (/^\p{Lu}\p{Ll}/u.test(description)) advice.push(s.startsUpper);
  if (/\s/.test(scope)) advice.push(s.scopeSpaces);

  const impact: Impact = breaking
    ? 'major'
    : inputs.type === 'feat'
      ? 'minor'
      : inputs.type === 'fix'
        ? 'patch'
        : 'none';

  return { header, body, footers, message, breaking, impact, advice };
}

/** The git command that makes this commit, one -m per paragraph block. */
export function commitCommand(commit: Commit): string {
  const footerText = commit.footers
    .map((footer) => `${footer.token}${footer.separator}${footer.value}`)
    .join('\n');
  const parts = [commit.header, commit.body, footerText].filter((part) => part !== '');
  return code`git commit ${parts.map((part) => code`-m ${shellQuote(part)}`).join(' ')}`;
}

const IMPACT_LABEL: Record<Impact, { label: string; hint: string }> = {
  major: { label: s.major, hint: s.impactHintMajor },
  minor: { label: s.minor, hint: s.impactHintMinor },
  patch: { label: s.patch, hint: s.impactHintPatch },
  none: { label: s.none, hint: s.impactHintNone },
};

export function commitReadout(inputs: Inputs): Readout {
  const commit = buildCommit(inputs);
  const impact = IMPACT_LABEL[commit.impact];
  const headerLength = charCount(commit.header);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.releaseImpact, value: impact.label, hint: impact.hint },
        { label: s.headerLength, value: s.characters(headerLength) },
      ],
    },
    { kind: 'code', title: s.message, text: commit.message, wrap: true },
    {
      kind: 'rows',
      title: s.details,
      rows: [{ label: s.command, value: commitCommand(commit), mono: true, copy: true }],
    },
    ...commit.advice.map((text) => ({ kind: 'note' as const, tone: 'warn' as Tone, text })),
  ];
  return {
    summary: {
      tone: commit.advice.length > 0 ? 'warn' : 'ok',
      text: commit.advice.length > 0 ? s.validWithNotes(commit.advice.length) : s.valid,
    },
    sections,
  };
}
