import { isCommonWord, wordTokens, type WordToken } from '@/engines/text-stats';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export const MAX_TARGETS = 10;
export const TOP_ROWS = 50;
/** Above this share a keyword starts to read as stuffed. A rule of thumb, not a rule. */
export const HIGH_DENSITY = 3;

const SKIPPED_ELEMENTS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'head',
  'title',
]);
const TAG_START = /^<\/?[a-zA-Z!?]/;
const TAG_NAME = /^<\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/;
const LOOKS_LIKE_HTML =
  /<(?:!doctype|html|head|body|p|div|span|a|h[1-6]|br|li|ul|ol|article|section|main|img)\b[^>]*>/i;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body.startsWith('#')) {
      const point =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/**
 * The words a reader sees in an HTML document: tags become spaces, comments and
 * the contents of scripts, styles and the head are dropped, common entities are
 * decoded. One pass with indexOf, so a hostile document cannot make it slow.
 */
export function htmlToText(html: string): string {
  const lower = html.toLowerCase();
  const out: string[] = [];
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open < 0) {
      out.push(html.slice(index));
      break;
    }
    out.push(html.slice(index, open));
    const rest = html.slice(open, open + 40);
    if (rest.startsWith('<!--')) {
      const close = html.indexOf('-->', open + 4);
      index = close < 0 ? html.length : close + 3;
      out.push(' ');
      continue;
    }
    if (!TAG_START.test(rest)) {
      out.push('<');
      index = open + 1;
      continue;
    }
    const close = html.indexOf('>', open);
    if (close < 0) {
      out.push(html.slice(open + 1));
      break;
    }
    index = close + 1;
    out.push(' ');
    const name = TAG_NAME.exec(rest)?.[1]?.toLowerCase();
    if (name && SKIPPED_ELEMENTS.has(name) && rest[1] !== '/' && html[close - 1] !== '/') {
      const end = lower.indexOf(`</${name}`, index);
      // </head> is optional in HTML; without it the body follows, and the head's
      // title, scripts and styles are skipped one by one instead.
      if (end < 0 && name === 'head') continue;
      if (end < 0) break;
      const endClose = html.indexOf('>', end);
      index = endClose < 0 ? html.length : endClose + 1;
    }
  }
  return decodeEntities(out.join(''));
}

export function shouldReadAsHtml(text: string, markup: Options['markup'], fileName = ''): boolean {
  if (markup !== 'auto') return markup === 'html';
  if (/\.x?html?$/i.test(fileName)) return true;
  return LOOKS_LIKE_HTML.test(text);
}

const BREAK = /[.!?;:,()[\]{}"“”…|/\\]|\n\s*\n/;
const HAS_LETTER = /\p{L}/u;

export type Phrase = { phrase: string; count: number; density: number };

export type Analysis = {
  words: number;
  distinct: number;
  phrases: Phrase[];
  /** How many different phrases passed the filters, before the top rows were taken. */
  candidates: number;
  targets: Phrase[];
};

/** Whether the gap between two words ends a phrase (punctuation or a blank line). */
function breaksAfter(text: string, tokens: readonly WordToken[]): boolean[] {
  return tokens.map((token, i) => {
    const next = tokens[i + 1];
    return !next || BREAK.test(text.slice(token.end, next.start));
  });
}

export function parseTargets(text: string): string[][] {
  const targets = text
    .split(/[,\n;]/)
    .map((part) => wordTokens(part).map((t) => t.word.toLowerCase()))
    .filter((words) => words.length > 0);
  if (targets.length > MAX_TARGETS) throw new ToolError(s.tooManyTargets(MAX_TARGETS));
  return targets;
}

export function analyse(
  text: string,
  options: Pick<Options, 'size' | 'common' | 'targets'>,
): Analysis {
  const tokens = wordTokens(text);
  if (tokens.length === 0) throw new ToolError(s.noWords);
  const words = tokens.map((t) => t.word.toLowerCase());
  const breaks = breaksAfter(text, tokens);
  const total = tokens.length;
  const n = options.size === 'three' ? 3 : options.size === 'two' ? 2 : 1;

  const counts = new Map<string, number>();
  for (let i = 0; i + n <= words.length; i += 1) {
    let ok = true;
    for (let k = 0; k < n - 1; k += 1) {
      if (breaks[i + k]) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const parts = words.slice(i, i + n);
    if (!parts.some((w) => HAS_LETTER.test(w))) continue;
    if (options.common) {
      const first = parts[0] ?? '';
      const last = parts[parts.length - 1] ?? '';
      if (isCommonWord(first) || isCommonWord(last)) continue;
    }
    const key = parts.join(' ');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const minCount = n > 1 ? 2 : 1;
  const ranked = [...counts]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const phrases = ranked
    .slice(0, TOP_ROWS)
    .map(([phrase, count]) => ({ phrase, count, density: (count / total) * 100 }));

  const targets = parseTargets(options.targets).map((target) => {
    let count = 0;
    for (let i = 0; i + target.length <= words.length; i += 1) {
      let hit = true;
      for (let k = 0; k < target.length; k += 1) {
        if (words[i + k] !== target[k] || (k < target.length - 1 && breaks[i + k])) {
          hit = false;
          break;
        }
      }
      if (hit) count += 1;
    }
    return { phrase: target.join(' '), count, density: (count / total) * 100 };
  });

  return {
    words: total,
    distinct: new Set(words).size,
    phrases,
    candidates: ranked.length,
    targets,
  };
}

const pct = (density: number) => formatFixed(density, 2);

export function inspect(text: string, options: Options, fileName = ''): Readout {
  const html = shouldReadAsHtml(text, options.markup, fileName);
  const result = analyse(html ? htmlToText(text) : text, options);
  const n = options.size === 'three' ? 3 : options.size === 'two' ? 2 : 1;
  const top = result.phrases[0];
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.topPhrase,
          value: top ? top.phrase : s.noneRepeated,
          hint: top ? s.timesAt(top.count, s.percent(pct(top.density))) : undefined,
        },
        { label: s.words, value: formatNumber(result.words, 0) },
        { label: s.distinctWords, value: formatNumber(result.distinct, 0) },
      ],
    },
  ];
  if (result.targets.length > 0) {
    sections.push({
      kind: 'table',
      title: s.yourKeywords,
      columns: [s.keyword, s.count, s.density],
      rows: result.targets.map((t) => [
        t.phrase,
        formatNumber(t.count, 0),
        s.percent(pct(t.density)),
      ]),
      numeric: [1, 2],
    });
    for (const t of result.targets) {
      if (t.count === 0) sections.push({ kind: 'note', tone: 'info', text: s.missing(t.phrase) });
      else if (t.density > HIGH_DENSITY) {
        sections.push({
          kind: 'note',
          tone: 'warn',
          text: s.highDensity(t.phrase, pct(t.density)),
        });
      }
    }
  }
  if (result.phrases.length === 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.noRepeats });
  } else {
    sections.push({
      kind: 'table',
      title: n === 1 ? s.topWords : s.topPhrases(n),
      columns: [s.phrase, s.count, s.density],
      rows: result.phrases.map((p) => [
        p.phrase,
        formatNumber(p.count, 0),
        s.percent(pct(p.density)),
      ]),
      numeric: [1, 2],
    });
    sections.push({
      kind: 'note',
      tone: 'neutral',
      text: s.shownOf(result.phrases.length, result.candidates),
    });
  }
  if (html) sections.push({ kind: 'note', tone: 'info', text: s.readAsHtml });
  return {
    summary: { tone: 'info', text: s.summary(result.words, result.distinct) },
    sections,
  };
}
