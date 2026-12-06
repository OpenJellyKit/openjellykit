import { graphemes } from '@/engines/post-length';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/*
 * How much of a subject an inbox shows depends on the app, the font and the
 * screen. These are typical figures for a phone held upright and a desktop
 * inbox row, used only to show roughly where the cut falls.
 */
export const PHONE_SUBJECT_CHARS = 38;
export const PHONE_PREVIEW_CHARS = 90;
export const DESKTOP_ROW_CHARS = 100;
export const DESKTOP_SUBJECT_CHARS = 70;
export const SHORT_SUBJECT_CHARS = 10;
/** Subjects compared at once; more lines are ignored, with a note. */
export const MAX_SUBJECTS = 100;
/** Subjects given a full report when several are compared. */
export const MAX_DETAILED = 10;

export type Check = { label: string; tone: Tone; text: string };

export type SubjectReport = {
  subject: string;
  characters: number;
  words: number;
  emoji: number;
  flagged: string[];
  fitsPhone: boolean;
  checks: Check[];
  /** Checks whose tone is warn or danger. */
  issues: number;
};

// A character drawn as emoji by default, one asked to be (U+FE0F), a flag or a
// keycap. Symbols such as ® and ™ are pictographic but drawn as text.
const EMOJI = /\p{Emoji_Presentation}|️|\p{Regional_Indicator}|⃣/u;
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu;
const MERGE_TAG = /\{\{[^{}]{1,60}\}\}|\*\|[^|]{1,60}\|\*|%%[^%]{1,60}%%|\[[A-Z_]{2,40}\]/u;
const REPLY_PREFIX = /^\s*((?:re|fw|fwd|aw|wg|tr|sv|vs)\s*:)/i;
const ALNUM = /[\p{L}\p{N}]/u;

export const PROMO_PHRASES: readonly string[] = s.promoPhrases.split('|');
export const RISKY_PHRASES: readonly string[] = s.riskyPhrases.split('|');

function normalizeQuotes(text: string): string {
  return text.replace(/[’‘`]/g, "'");
}

/** Cut `text` to `max` characters as people count them, with an ellipsis when cut. */
export function truncate(text: string, max: number): { text: string; cut: boolean } {
  const parts = graphemes(text);
  if (parts.length <= max) return { text, cut: false };
  return { text: parts.slice(0, max).join('').trimEnd() + s.ellipsis, cut: true };
}

/**
 * Phrases from `list` that appear in `text` as whole words, as written in the
 * text. A phrase that starts or ends with a letter or digit must not run into
 * one in the text, so "free" does not match "freedom".
 */
export function findPhrases(text: string, list: readonly string[]): string[] {
  const lower = normalizeQuotes(text).toLowerCase();
  // Lower-casing can change length (İ), so matches are read back only when it does not.
  const sameLength = lower.length === text.length;
  const found: string[] = [];
  for (const entry of list) {
    const phrase = normalizeQuotes(entry).toLowerCase();
    let from = 0;
    while (from <= lower.length) {
      const at = lower.indexOf(phrase, from);
      if (at < 0) break;
      const end = at + phrase.length;
      const startsWord = ALNUM.test(phrase.charAt(0));
      const endsWord = ALNUM.test(phrase.charAt(phrase.length - 1));
      const before = at > 0 ? lower.charAt(at - 1) : '';
      const after = lower.charAt(end);
      if ((!startsWord || !ALNUM.test(before)) && (!endsWord || !ALNUM.test(after))) {
        found.push(sameLength ? text.slice(at, end) : phrase);
        break;
      }
      from = at + 1;
    }
  }
  return found;
}

function capsWords(text: string): { words: string[]; all: boolean } {
  const words = text.match(WORD) ?? [];
  const cased = words.filter((w) => w.toLowerCase() !== w.toUpperCase());
  const shouting = cased.filter(
    (w) => w === w.toUpperCase() && Array.from(w.replace(/[^\p{L}]/gu, '')).length >= 3,
  );
  return {
    words: [...new Set(shouting)],
    all: cased.length >= 2 && shouting.length === cased.length,
  };
}

/** Everything this tool checks about one subject line. */
export function analyzeSubject(subject: string): SubjectReport {
  const parts = graphemes(subject);
  const characters = parts.length;
  const words = (subject.match(WORD) ?? []).length;
  const emoji = parts.filter((p) => EMOJI.test(p)).length;
  const checks: Check[] = [];

  if (characters === 0) checks.push({ label: s.lengthLabel, tone: 'danger', text: s.lengthEmpty });
  else if (characters < SHORT_SUBJECT_CHARS)
    checks.push({ label: s.lengthLabel, tone: 'warn', text: s.lengthShort(characters) });
  else if (characters <= PHONE_SUBJECT_CHARS)
    checks.push({ label: s.lengthLabel, tone: 'ok', text: s.lengthGood(characters) });
  else if (characters <= DESKTOP_SUBJECT_CHARS)
    checks.push({
      label: s.lengthLabel,
      tone: 'info',
      text: s.lengthPhoneCut(characters, PHONE_SUBJECT_CHARS),
    });
  else checks.push({ label: s.lengthLabel, tone: 'warn', text: s.lengthLong(characters) });

  const caps = capsWords(subject);
  if (caps.all) checks.push({ label: s.capsLabel, tone: 'danger', text: s.capsAll });
  else if (caps.words.length > 0)
    checks.push({ label: s.capsLabel, tone: 'warn', text: s.capsSome(caps.words.join(', ')) });
  else checks.push({ label: s.capsLabel, tone: 'ok', text: s.capsNone });

  const run = /[!?¡¿]{2,}/.exec(subject);
  const bangs = (subject.match(/[!¡]/g) ?? []).length;
  if (run) checks.push({ label: s.punctuationLabel, tone: 'warn', text: s.punctuationRun(run[0]) });
  else if (bangs > 1)
    checks.push({ label: s.punctuationLabel, tone: 'warn', text: s.punctuationMany(bangs) });
  else checks.push({ label: s.punctuationLabel, tone: 'ok', text: s.punctuationOk });

  if (emoji === 0) checks.push({ label: s.emojiLabel, tone: 'neutral', text: s.emojiNone });
  else if (emoji <= 3) checks.push({ label: s.emojiLabel, tone: 'info', text: s.emojiSome(emoji) });
  else checks.push({ label: s.emojiLabel, tone: 'warn', text: s.emojiMany(emoji) });

  const promo = findPhrases(subject, PROMO_PHRASES);
  const risky = findPhrases(subject, RISKY_PHRASES);
  if (risky.length > 0)
    checks.push({ label: s.phrasesLabel, tone: 'warn', text: s.phrasesRisky(s.joinList(risky)) });
  if (promo.length > 0)
    checks.push({ label: s.phrasesLabel, tone: 'info', text: s.phrasesPromo(s.joinList(promo)) });
  if (risky.length === 0 && promo.length === 0)
    checks.push({ label: s.phrasesLabel, tone: 'ok', text: s.phrasesNone });

  const reply = REPLY_PREFIX.exec(subject);
  if (reply?.[1]) checks.push({ label: s.replyLabel, tone: 'warn', text: s.replyFake(reply[1]) });

  if (/[$€£¥₹]{2,}/u.test(subject))
    checks.push({ label: s.currencyLabel, tone: 'warn', text: s.currencyRun });

  const merge = MERGE_TAG.exec(subject);
  if (merge) checks.push({ label: s.mergeLabel, tone: 'info', text: s.mergeFound(merge[0]) });

  if (characters > 0 && (subject !== subject.trim() || /\s{2,}/u.test(subject)))
    checks.push({ label: s.spacingLabel, tone: 'info', text: s.spacingIssue });

  return {
    subject,
    characters,
    words,
    emoji,
    flagged: [...risky, ...promo],
    fitsPhone: characters <= PHONE_SUBJECT_CHARS,
    checks,
    issues: checks.filter((c) => c.tone === 'warn' || c.tone === 'danger').length,
  };
}

function worstTone(report: SubjectReport): Tone {
  if (report.checks.some((c) => c.tone === 'danger')) return 'danger';
  if (report.issues > 0) return 'warn';
  return 'ok';
}

function previewRows(subject: string, preheader: string): ReadoutRow[] {
  const phone = truncate(subject, PHONE_SUBJECT_CHARS);
  const pre = preheader.trim();
  const phonePreview = pre ? truncate(pre, PHONE_PREVIEW_CHARS) : null;
  const row = truncate(s.previewJoin(subject.trim(), pre || s.noPreheader), DESKTOP_ROW_CHARS);
  return [
    {
      label: s.phoneSubject,
      value: phone.text,
      hint: s.previewHint(PHONE_SUBJECT_CHARS),
      tone: phone.cut ? 'warn' : 'neutral',
    },
    {
      label: s.phonePreview,
      value: phonePreview ? phonePreview.text : s.noPreheader,
      hint: s.previewHint(PHONE_PREVIEW_CHARS),
    },
    { label: s.desktopRow, value: row.text, hint: s.previewHint(DESKTOP_ROW_CHARS) },
  ];
}

function detailSections(
  report: SubjectReport,
  preheader: string,
  title?: string,
): ReadoutSection[] {
  return [
    {
      kind: 'stats',
      ...(title ? { title } : {}),
      stats: [
        { label: s.characters, value: formatNumber(report.characters, 0) },
        { label: s.words, value: formatNumber(report.words, 0) },
        { label: s.emoji, value: formatNumber(report.emoji, 0) },
        { label: s.flagged, value: formatNumber(report.flagged.length, 0) },
      ],
    },
    { kind: 'rows', title: s.previewTitle, rows: previewRows(report.subject, preheader) },
    {
      kind: 'rows',
      title: s.checksTitle,
      rows: report.checks.map((c) => ({ label: c.label, value: c.text, tone: c.tone })),
    },
  ];
}

/** The subject lines in the input: one per line, blank lines skipped. */
export function subjectLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/[\t\v\f\r]/g, ' '))
    .filter((line) => line.trim() !== '');
}

export function inspect(text: string, options: Pick<Options, 'preheader'>): Readout {
  const all = subjectLines(text);
  if (all.length === 0) throw new ToolError(s.noSubject);
  const lines = all.slice(0, MAX_SUBJECTS);
  const preheader = options.preheader.replace(/\s+/gu, ' ');
  const reports = lines.map(analyzeSubject);
  const caveat: ReadoutSection = { kind: 'note', tone: 'info', text: s.caveat };

  const first = reports[0];
  if (reports.length === 1 && first) {
    return {
      summary: {
        tone: worstTone(first),
        text: first.issues === 0 ? s.summaryClean : s.summaryIssues(first.issues),
      },
      sections: [...detailSections(first, preheader), caveat],
    };
  }

  const sections: ReadoutSection[] = [];
  if (all.length > lines.length)
    sections.push({ kind: 'note', tone: 'warn', text: s.moreLines(lines.length, all.length) });
  sections.push({
    kind: 'table',
    title: s.compareTitle,
    columns: [s.colSubject, s.colCharacters, s.colPhone, s.colIssues],
    rows: reports.map((r) => [
      r.subject.trim(),
      formatNumber(r.characters, 0),
      r.fitsPhone ? s.fits : s.cut,
      formatNumber(r.issues, 0),
    ]),
    numeric: [1, 3],
  });
  reports.slice(0, MAX_DETAILED).forEach((r, index) => {
    sections.push(...detailSections(r, preheader, s.detailTitle(index + 1)));
  });
  sections.push(caveat);
  const total = reports.reduce((sum, r) => sum + r.issues, 0);
  return {
    summary: { tone: total === 0 ? 'ok' : 'warn', text: s.summaryMany(reports.length) },
    sections,
  };
}
