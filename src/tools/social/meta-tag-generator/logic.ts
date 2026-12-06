import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import type { Inputs } from './options';
import { s } from './strings';

/** Where search results commonly cut a title or description, in characters. */
export const TITLE_SOFT_LIMIT = 60;
export const DESCRIPTION_SOFT_MAX = 160;
export const DESCRIPTION_SOFT_MIN = 70;

const ROBOTS: Record<Exclude<Inputs['robots'], 'omit'>, string> = {
  index: code`index, follow`,
  noindex: code`noindex, follow`,
  nofollow: code`index, nofollow`,
  none: code`noindex, nofollow`,
};

/** Escapes text for a double-quoted attribute value or element content. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Collapses runs of whitespace, line breaks included, into single spaces. */
function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** An absolute http(s) address, or a ToolError naming the field. */
export function checkAbsoluteUrl(raw: string, what: string): string {
  const text = raw.trim();
  let parsed: URL;
  try {
    if (/\s/.test(text)) throw new TypeError();
    parsed = new URL(text);
  } catch {
    throw new ToolError(s.badUrl(what));
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ToolError(s.badUrl(what));
  }
  return text;
}

/** "@name" from "name" or "@name"; empty stays empty. */
export function normaliseHandle(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  const bare = text.startsWith('@') ? text.slice(1) : text;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(bare)) throw new ToolError(s.badHandle(text));
  return `@${bare}`;
}

export function normaliseLocale(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  if (!/^[a-z]{2,3}_[A-Z]{2}$/.test(text)) throw new ToolError(s.badLocale(text));
  return text;
}

const meta = (attribute: 'name' | 'property', key: string, value: string) =>
  code`<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;

export type MetaTags = {
  /** One tag per line. */
  html: string;
  tags: number;
  warnings: string[];
  titleChars: number;
  descriptionChars: number;
};

export function buildMetaTags(input: Inputs): MetaTags {
  const title = tidy(input.title);
  if (!title) throw new ToolError(s.noTitle);
  const description = tidy(input.description);
  const url = input.url.trim() ? checkAbsoluteUrl(input.url, s.urlWhat) : '';
  const image = input.image.trim() ? checkAbsoluteUrl(input.image, s.imageWhat) : '';
  const imageAlt = tidy(input.imageAlt);
  const siteName = tidy(input.siteName);
  const locale = normaliseLocale(input.locale);
  const site = normaliseHandle(input.twitterSite);
  const creator = normaliseHandle(input.twitterCreator);

  const lines: string[] = [];
  if (input.basics) {
    lines.push(code`<meta charset="utf-8">`);
    lines.push(meta('name', 'viewport', code`width=device-width, initial-scale=1`));
  }
  lines.push(code`<title>${escapeHtml(title)}</title>`);
  if (description) lines.push(meta('name', 'description', description));
  if (input.robots !== 'omit') lines.push(meta('name', 'robots', ROBOTS[input.robots]));
  if (url) lines.push(code`<link rel="canonical" href="${escapeHtml(url)}">`);

  lines.push(meta('property', 'og:type', input.ogType));
  lines.push(meta('property', 'og:title', title));
  if (description) lines.push(meta('property', 'og:description', description));
  if (url) lines.push(meta('property', 'og:url', url));
  if (siteName) lines.push(meta('property', 'og:site_name', siteName));
  if (image) {
    lines.push(meta('property', 'og:image', image));
    if (imageAlt) lines.push(meta('property', 'og:image:alt', imageAlt));
  }
  if (locale) lines.push(meta('property', 'og:locale', locale));

  lines.push(meta('name', 'twitter:card', input.twitterCard));
  if (site) lines.push(meta('name', 'twitter:site', site));
  if (creator) lines.push(meta('name', 'twitter:creator', creator));
  if (input.repeatTwitter) {
    lines.push(meta('name', 'twitter:title', title));
    if (description) lines.push(meta('name', 'twitter:description', description));
    if (image) {
      lines.push(meta('name', 'twitter:image', image));
      if (imageAlt) lines.push(meta('name', 'twitter:image:alt', imageAlt));
    }
  }

  const titleChars = charCount(title);
  const descriptionChars = charCount(description);
  const warnings: string[] = [];
  if (titleChars > TITLE_SOFT_LIMIT) warnings.push(s.titleLength(titleChars));
  if (!description) warnings.push(s.noDescription);
  else if (descriptionChars > DESCRIPTION_SOFT_MAX)
    warnings.push(s.descriptionLong(descriptionChars));
  else if (descriptionChars < DESCRIPTION_SOFT_MIN)
    warnings.push(s.descriptionShort(descriptionChars));
  if (!image) {
    warnings.push(input.twitterCard === 'summary_large_image' ? s.smallCardImage : s.noImage);
  } else if (!imageAlt) warnings.push(s.noAlt);

  return { html: lines.join('\n'), tags: lines.length, warnings, titleChars, descriptionChars };
}

export function calculate(input: Inputs): Readout {
  const result = buildMetaTags(input);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.titleChars, value: String(result.titleChars) },
        { label: s.descriptionChars, value: String(result.descriptionChars) },
      ],
    },
    { kind: 'code', title: s.html, text: result.html, wrap: true },
    ...result.warnings.map((text): ReadoutSection => ({ kind: 'note', tone: 'warn', text })),
  ];
  return { summary: { tone: 'ok', text: s.tagCount(result.tags) }, sections };
}
