import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** Width in CSS pixels of a text drawn in a CSS font. Canvas measureText in the browser. */
export type Measure = (text: string, font: string) => number;

export const FONT_FAMILY = code`Arial, Helvetica, sans-serif`;
export const TITLE_FONT = code`20px ${FONT_FAMILY}`;
export const DESCRIPTION_FONT = code`14px ${FONT_FAMILY}`;

let segmenter: Intl.Segmenter | null | undefined;

/** Splits into characters as people see them, so a cut never lands inside an emoji. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!segmenter) return Array.from(text);
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

export type Fit = {
  /** The text as it would be shown, with the ellipsis when it was cut. */
  shown: string;
  cut: boolean;
  /** Width of the whole text, uncut. */
  width: number;
  /** Characters of the original that are still shown. */
  shownChars: number;
  totalChars: number;
};

/**
 * Cuts a text to the longest start that fits the width with an ellipsis after
 * it, backing off to the last space when one is near, as result pages do.
 */
export function fitText(text: string, limit: number, font: string, measure: Measure): Fit {
  const width = measure(text, font);
  const parts = graphemes(text);
  const totalChars = parts.length;
  if (width <= limit) return { shown: text, cut: false, width, shownChars: totalChars, totalChars };

  const withEllipsis = (count: number) => parts.slice(0, count).join('').trimEnd() + s.ellipsis;
  // Width grows with every character added, so the longest fitting start can be found by halving.
  let low = 0;
  let high = parts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(withEllipsis(middle), font) <= limit) low = middle;
    else high = middle - 1;
  }
  let prefix = parts.slice(0, low).join('');
  const space = prefix.lastIndexOf(' ');
  if (space > 0 && space >= prefix.length * 0.6) prefix = prefix.slice(0, space);
  prefix = prefix.trimEnd();
  return {
    shown: prefix ? prefix + s.ellipsis : s.ellipsis.trim(),
    cut: true,
    width,
    shownChars: graphemes(prefix).length,
    totalChars,
  };
}

/** "example.com › shop › mugs" from an address; the text itself when it is not one. */
export function breadcrumb(raw: string): string {
  const text = raw.trim();
  if (!text) return s.example;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return text;
  }
  const segments = url.pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
  return [url.host, ...segments].join(code` › `);
}

export type Snippet = {
  crumb: string;
  title: Fit;
  description: Fit | null;
};

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function snippet(input: Inputs, measure: Measure): Snippet {
  const title = tidy(input.title);
  if (!title) throw new ToolError(s.noTitle);
  const description = tidy(input.description);
  return {
    crumb: breadcrumb(input.url),
    title: fitText(title, input.titleWidth, TITLE_FONT, measure),
    description: description
      ? fitText(description, input.descriptionWidth, DESCRIPTION_FONT, measure)
      : null,
  };
}

export function calculate(input: Inputs, measure: Measure): Readout {
  const result = snippet(input, measure);
  const { title, description } = result;
  const stats = [
    {
      label: s.titleStat,
      value: s.ofLimit(Math.round(title.width), input.titleWidth),
      hint: s.chars(title.totalChars),
    },
  ];
  if (description) {
    stats.push({
      label: s.descriptionStat,
      value: s.ofLimit(Math.round(description.width), input.descriptionWidth),
      hint: s.chars(description.totalChars),
    });
  }
  const notes: ReadoutSection[] = [];
  if (title.cut) {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.titleCut(title.shownChars, title.totalChars),
    });
  }
  if (!description) notes.push({ kind: 'note', tone: 'info', text: s.noDescription });
  else if (description.cut) {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.descriptionCut(description.shownChars, description.totalChars),
    });
  }
  const anyCut = title.cut || Boolean(description?.cut);
  return {
    summary: anyCut ? { tone: 'warn', text: s.cutSummary } : { tone: 'ok', text: s.fits },
    sections: [
      { kind: 'stats', stats },
      ...notes,
      { kind: 'note', tone: 'neutral', text: s.fontNote },
    ],
  };
}
