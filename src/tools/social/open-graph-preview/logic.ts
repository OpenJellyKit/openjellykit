import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import { s } from './strings';

/** Most tags listed in the table; a page with more is unusual and the rest are counted. */
export const TABLE_LIMIT = 300;

export type Tag = { key: string; value: string };

export type Card = {
  title: string;
  titleFrom: string;
  description: string;
  descriptionFrom: string;
  /** As written in the page; may be relative. */
  image: string;
  imageFrom: string;
  imageAlt: string;
  imageWidth: number | null;
  imageHeight: number | null;
  url: string;
  urlFrom: string;
  /** Host name for display, without "www.". Empty when the page gives no full address. */
  host: string;
  siteName: string;
  type: string;
  card: string;
  tags: Tag[];
  warnings: string[];
};

export type ParseHtml = (html: string) => Document;

/**
 * DOMParser builds an inert document: scripts do not run and images, styles and
 * frames are not fetched, so pasted HTML can be read safely.
 */
const parseWithDom: ParseHtml = (html) => new DOMParser().parseFromString(html, 'text/html');

function tidy(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function isAbsolute(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function hostOf(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function dimension(text: string | undefined): number | null {
  if (!text || !/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value > 0 ? value : null;
}

/** Reads the title, meta tags and canonical link of an HTML document. */
export function readCard(html: string, parse: ParseHtml = parseWithDom): Card {
  const doc = parse(html);
  const tags: Tag[] = [];
  // Keyed by the tag name; a Map, so a key such as __proto__ is just a key.
  const first = new Map<string, string>();
  for (const element of Array.from(doc.querySelectorAll('meta'))) {
    const key = tidy(
      element.getAttribute('property') ?? element.getAttribute('name'),
    ).toLowerCase();
    const value = tidy(element.getAttribute('content'));
    if (!key) continue;
    tags.push({ key, value });
    if (!first.has(key) && value) first.set(key, value);
  }
  const pageTitle = tidy(doc.querySelector('title')?.textContent);
  const canonical = tidy(doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href'));
  if (pageTitle) tags.unshift({ key: code`<title>`, value: pageTitle });
  if (canonical) tags.push({ key: code`<link rel="canonical">`, value: canonical });

  const pick = (...keys: string[]): [string, string] => {
    for (const key of keys) {
      const value =
        key === '<title>' ? pageTitle : key === 'canonical' ? canonical : first.get(key);
      if (value) return [value, key === 'canonical' ? code`<link rel="canonical">` : key];
    }
    return ['', ''];
  };

  const [title, titleFrom] = pick('og:title', 'twitter:title', '<title>');
  const [description, descriptionFrom] = pick(
    'og:description',
    'twitter:description',
    'description',
  );
  const [image, imageFrom] = pick(
    'og:image',
    'og:image:url',
    'og:image:secure_url',
    'twitter:image',
    'twitter:image:src',
  );
  const [url, urlFrom] = pick('og:url', 'canonical');
  if (!title && !description && !image && tags.length === 0) {
    throw new ToolError(s.nothingFound);
  }

  const imageWidth = dimension(first.get('og:image:width'));
  const imageHeight = dimension(first.get('og:image:height'));
  const imageAlt = first.get('og:image:alt') ?? first.get('twitter:image:alt') ?? '';
  const card = first.get('twitter:card') ?? '';

  const warnings: string[] = [];
  if (!first.has('og:title')) warnings.push(s.missingOgTitle);
  if (!first.has('og:description')) warnings.push(s.missingOgDescription);
  if (!image) warnings.push(s.missingImage);
  else {
    if (!isAbsolute(image)) warnings.push(s.relative(imageFrom, image));
    if (imageWidth !== null && imageHeight !== null && (imageWidth < 600 || imageHeight < 315)) {
      warnings.push(s.smallImage(imageWidth, imageHeight));
    }
    if (!imageAlt) warnings.push(s.noAlt);
  }
  if (!url) warnings.push(s.missingUrl);
  else if (!isAbsolute(url)) warnings.push(s.relative(urlFrom, url));
  const titleLength = charCount(title);
  if (titleLength > 70) warnings.push(s.longTitle(titleLength));
  if (!card) warnings.push(s.noCard);

  return {
    title,
    titleFrom,
    description,
    descriptionFrom,
    image,
    imageFrom,
    imageAlt,
    imageWidth,
    imageHeight,
    url,
    urlFrom,
    host: isAbsolute(url) ? hostOf(url) : isAbsolute(image) ? hostOf(image) : '',
    siteName: first.get('og:site_name') ?? '',
    type: first.get('og:type') ?? '',
    card,
    tags,
    warnings,
  };
}

/** Which large-image layout fits: a large card unless the page asks for the small one. */
export function prefersLargeImage(card: Card): boolean {
  return Boolean(card.image) && card.card !== 'summary';
}

export function cardReadout(card: Card): Readout {
  const row = (label: string, value: string, from: string): ReadoutRow => ({
    label,
    value: value || s.notSet,
    hint: from || undefined,
    tone: value ? undefined : 'warn',
  });
  const listed = card.tags.slice(0, TABLE_LIMIT);
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      rows: [
        row(s.title, card.title, card.titleFrom),
        row(s.description, card.description, card.descriptionFrom),
        { ...row(s.image, card.image, card.imageFrom), mono: true },
        { ...row(s.url, card.url, card.urlFrom), mono: true },
        row(s.siteName, card.siteName, card.siteName ? code`og:site_name` : ''),
        row(s.type, card.type, card.type ? code`og:type` : ''),
        row(s.card, card.card, card.card ? code`twitter:card` : ''),
      ],
    },
    ...card.warnings.map((text): ReadoutSection => ({ kind: 'note', tone: 'warn', text })),
    {
      kind: 'table',
      title: s.allTags(card.tags.length),
      columns: [s.field, s.value],
      rows: listed.map((tag) => [tag.key, tag.value]),
    },
  ];
  if (card.tags.length > TABLE_LIMIT) {
    sections.push({ kind: 'note', tone: 'info', text: s.shownOf(TABLE_LIMIT, card.tags.length) });
  }
  return {
    summary: {
      tone: card.warnings.length > 0 ? 'warn' : 'ok',
      text: s.found(card.tags.length),
    },
    sections,
  };
}
