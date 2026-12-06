/*
 * Making an email's HTML safe to look at.
 *
 * An email's HTML is hostile input: besides scripts (which <SafeHtml> removes)
 * it can make the reader's browser fetch things the moment it is shown, which
 * tells the sender the message was opened, from where and when. So every
 * reference to anything outside the message is removed here, before the HTML
 * is sanitised for display: remote and relative images, `srcset`, `background`
 * attributes, style blocks and style attributes (whose `url()` and `@import`
 * fetch), linked stylesheets, media, frames, objects and forms. Images the
 * message carries itself (`cid:`) are swapped for `data:` URLs of their bytes.
 *
 * This needs an HTML parser, so it runs where a DOM does (a page, or jsdom in
 * tests), not in a worker. Parsing with DOMParser is inert: nothing in the
 * parsed document is fetched or run.
 */
import { bytesToBase64 } from '@/engines/base64';
import { code } from '@/lib/strings';
import type { EmailFile } from './types';

/** A link in the message: where it really goes, and what it says. */
export type EmailLink = {
  href: string;
  /** The link's visible text, trimmed and shortened to 200 characters. */
  text: string;
  /** Host name of an http(s) link, lowercase, or null. */
  host: string | null;
  /** The visible text is itself an address on another site than the one the link opens. */
  mismatch: boolean;
};

export type SecuredHtml = {
  /** HTML with no reference outside the message. Still display it only through <SafeHtml>. */
  html: string;
  /** Images that would have been fetched (remote, relative or `srcset` sources, `background` attributes). */
  blockedImages: number;
  /** Of those, images 2 pixels or smaller, or hidden: the usual tracking pixels. */
  trackingPixels: number;
  /** References to outside files in CSS: `url()`, `@import`, linked stylesheets. */
  blockedStyles: number;
  /** Other content that would have been fetched or run: media, frames, objects, forms, scripts. */
  blockedOther: number;
  /** Images shown from the message's own files. */
  inlineImages: number;
  /** Links in document order, at most `MAX_LINKS`. */
  links: EmailLink[];
  /** How many links there are in all. */
  linkCount: number;
  /** How many of all the links have text naming another address than the one they open. */
  mismatchedLinks: number;
};

export const MAX_LINKS = 1000;

const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]*$/i;
const INLINE_TYPES = /^image\/(?:png|jpeg|gif|webp|bmp|avif)$/;
const CSS_URL = /url\(\s*(['"]?)([^'")]*)\1\s*\)|@import\s+(['"])([^'"]*)\3/gi;

/** Elements removed with their content: they fetch, run or submit. */
const REMOVE = [
  'script',
  'noscript',
  'template',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'audio',
  'video',
  'source',
  'track',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'portal',
  'base',
  'meta',
  'title',
  'map',
  'area',
];

/** Elements counted as blocked even when they carry no address. */
const ACTIVE = ['iframe', 'frame', 'object', 'embed', 'applet', 'form', 'portal'];

/** Attributes that fetch or point somewhere, on any element. */
const FETCHING = [
  'srcset',
  'lowsrc',
  'dynsrc',
  'poster',
  'data',
  'codebase',
  'archive',
  'action',
  'formaction',
  'ping',
  'longdesc',
  'manifest',
  'xlink:href',
];
/**
 * Attributes that would tie the message to the page around it: a class names
 * the site's own styles (a "fixed inset-0" box covers the page), an id or name
 * shadows the page's, a tabindex or accesskey takes over the keyboard, and a
 * role or ARIA attribute (removed by prefix) speaks in the site's voice.
 */
const PAGE_HOOKS = [
  'class',
  'id',
  'name',
  'tabindex',
  'accesskey',
  'autofocus',
  'popover',
  'role',
  'usemap',
];
/** Presentational colours, dropped so the text reads in a light and a dark theme alike. */
const COLOURS = ['bgcolor', 'color', 'text', 'link', 'vlink', 'alink'];

type Counts = Omit<SecuredHtml, 'html' | 'links' | 'linkCount' | 'mismatchedLinks'>;

function remoteCssReferences(css: string): number {
  let count = 0;
  for (const match of css.matchAll(CSS_URL)) {
    const target = (match[2] ?? match[4] ?? '').trim();
    if (target && !/^(?:data:|cid:|#)/i.test(target)) count += 1;
  }
  return count;
}

function pixels(value: string | null): number | null {
  if (value === null) return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(value);
  return match ? Number(match[1]) : null;
}

function isTrackingPixel(element: Element): boolean {
  const width = pixels(element.getAttribute('width'));
  const height = pixels(element.getAttribute('height'));
  if ((width !== null && width <= 2) || (height !== null && height <= 2)) return true;
  const style = (element.getAttribute('style') ?? '').toLowerCase().replace(/\s+/g, '');
  return (
    /display:none|visibility:hidden|opacity:0(?![.\d])/.test(style) ||
    /(?:^|;)(?:max-)?(?:width|height):[0-2](?:px)?(?:;|$)/.test(style)
  );
}

function shorten(text: string, length: number): string {
  const characters = Array.from(text);
  return characters.length > length ? `${characters.slice(0, length - 1).join('')}…` : text;
}

function hostOf(href: string): string | null {
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.hostname.toLowerCase()
      : null;
  } catch {
    return null;
  }
}

const SHOWN_ADDRESS =
  /^(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})\.?(?::\d+)?(?:[/?#]\S*)?$/i;

/** Whether two host names belong to unrelated sites (neither is the other or a subdomain of it). */
function unrelated(a: string, b: string): boolean {
  const left = a.replace(/^www\./, '');
  const right = b.replace(/^www\./, '');
  return !(left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`));
}

/** The link's text names an address on another site than its href opens. */
export function isMismatchedLink(text: string, href: string): boolean {
  const shown = SHOWN_ADDRESS.exec(text.trim());
  if (!shown) return false;
  const textHost = (shown[1] ?? '').toLowerCase();
  // A bare word with a dot ("report.pdf") is not an address unless it says so.
  if (
    !/^(?:https?:\/\/|www\.)/i.test(text.trim()) &&
    !/\.(?:com|org|net|[a-z]{2})$/i.test(textHost)
  )
    return false;
  const host = hostOf(href);
  if (host === null) return /^(?:https?:\/\/|www\.)/i.test(text.trim());
  return unrelated(textHost, host);
}

function inlineSource(src: string, inline: Map<string, EmailFile>): string | null {
  let id = src.slice(4).trim();
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the id as written when it is not valid percent-encoding.
  }
  const file = inline.get(id.replace(/^<|>$/g, '').toLowerCase());
  if (!file || !INLINE_TYPES.test(file.type)) return null;
  return code`data:${file.type};base64,${bytesToBase64(file.bytes)}`;
}

/** Replaces an image with its alternative text, or removes it when it has none. */
function replaceImage(image: Element): void {
  const alt = (image.getAttribute('alt') ?? '').trim();
  if (alt) {
    const span = image.ownerDocument.createElement('span');
    span.textContent = alt;
    image.replaceWith(span);
  } else {
    image.remove();
  }
}

function neutralise(document: Document, inline: Map<string, EmailFile>, counts: Counts): void {
  for (const element of Array.from(document.querySelectorAll('link'))) {
    const rel = (element.getAttribute('rel') ?? '').toLowerCase();
    if (element.getAttribute('href')) {
      if (rel.includes('stylesheet')) counts.blockedStyles += 1;
      else counts.blockedOther += 1;
    }
    element.remove();
  }
  for (const element of Array.from(document.querySelectorAll('style'))) {
    counts.blockedStyles += remoteCssReferences(element.textContent ?? '');
    element.remove();
  }
  // Counted before anything is removed: a form takes its image buttons with it.
  for (const element of Array.from(document.querySelectorAll('input'))) {
    if (
      (element.getAttribute('type') ?? '').toLowerCase() === 'image' &&
      element.hasAttribute('src')
    )
      counts.blockedImages += 1;
  }
  for (const element of Array.from(document.querySelectorAll(REMOVE.join(',')))) {
    const name = element.localName;
    const fetches =
      name !== 'input' &&
      (element.hasAttribute('src') ||
        element.hasAttribute('data') ||
        element.hasAttribute('poster'));
    if (name === 'script' || fetches || ACTIVE.includes(name)) counts.blockedOther += 1;
    element.remove();
  }

  for (const image of Array.from(document.querySelectorAll('img'))) {
    const src = (image.getAttribute('src') ?? '').trim();
    const extra = ['srcset', 'lowsrc', 'dynsrc'].some((name) => image.hasAttribute(name));
    if (/^cid:/i.test(src)) {
      const data = inlineSource(src, inline);
      if (data) {
        image.setAttribute('src', data);
        counts.inlineImages += 1;
        for (const name of ['srcset', 'lowsrc', 'dynsrc']) image.removeAttribute(name);
        continue;
      }
      replaceImage(image);
      continue;
    }
    if (DATA_IMAGE.test(src) && !extra) continue;
    if (src || extra) {
      counts.blockedImages += 1;
      if (isTrackingPixel(image)) counts.trackingPixels += 1;
    }
    replaceImage(image);
  }

  for (const element of Array.from(document.querySelectorAll('*'))) {
    const style = element.getAttribute('style');
    if (style !== null) {
      counts.blockedStyles += remoteCssReferences(style);
      element.removeAttribute('style');
    }
    const background = element.getAttribute('background');
    if (background !== null) {
      if (background.trim() && !DATA_IMAGE.test(background.trim())) counts.blockedImages += 1;
      element.removeAttribute('background');
    }
    for (const name of FETCHING) {
      if (element.hasAttribute(name)) {
        counts.blockedOther += 1;
        element.removeAttribute(name);
      }
    }
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.localName === 'href' && attribute.namespaceURI !== null) {
        element.removeAttributeNode(attribute);
      }
    }
    for (const name of COLOURS) element.removeAttribute(name);
    for (const name of PAGE_HOOKS) element.removeAttribute(name);
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name.toLowerCase().startsWith('aria-')) element.removeAttributeNode(attribute);
    }
    const name = element.localName;
    if (name !== 'img' && element.hasAttribute('src')) {
      counts.blockedOther += 1;
      element.removeAttribute('src');
    }
    if (name !== 'a' && name !== 'area' && element.hasAttribute('href')) {
      element.removeAttribute('href');
    }
  }
}

/** References still pointing outside the message after a round trip, if any. */
function leftovers(document: Document): number {
  return document.querySelectorAll(
    [
      'link',
      'style',
      ...REMOVE,
      '[style]',
      '[background]',
      '[srcset]',
      ...PAGE_HOOKS.map((name) => `[${name}]`),
      ...FETCHING.filter((name) => !name.includes(':')).map((name) => `[${name}]`),
      ':not(img)[src]',
      'img:not([src^="data:"])',
    ].join(','),
  ).length;
}

function collectLinks(document: Document): {
  links: EmailLink[];
  linkCount: number;
  mismatchedLinks: number;
} {
  const links: EmailLink[] = [];
  let mismatchedLinks = 0;
  const anchors = Array.from(document.querySelectorAll('a[href], area[href]'));
  for (const anchor of anchors) {
    const href = (anchor.getAttribute('href') ?? '').trim();
    // The address shows on hover too, so where a link goes is never hidden.
    anchor.setAttribute('title', href);
    const text = shorten((anchor.textContent ?? '').replace(/\s+/g, ' ').trim(), 200);
    const mismatch = isMismatchedLink(text, href);
    if (mismatch) mismatchedLinks += 1;
    if (links.length < MAX_LINKS) links.push({ href, text, host: hostOf(href), mismatch });
  }
  return { links, linkCount: anchors.length, mismatchedLinks };
}

function defaultParse(html: string): Document {
  if (typeof DOMParser === 'undefined') throw new Error('secureEmailHtml needs a DOM.');
  return new DOMParser().parseFromString(html, 'text/html');
}

/**
 * Removes every reference to content outside the message from an email's
 * HTML and reports what was removed and which links it holds. `inline` are
 * the message's inline images, shown in place of their `cid:` references.
 * The result is checked by parsing it again; anything that reappears is
 * removed in another pass, and images are dropped entirely if it persists.
 */
export function secureEmailHtml(
  html: string,
  inline: readonly EmailFile[] = [],
  parse: (html: string) => Document = defaultParse,
): SecuredHtml {
  const byId = new Map<string, EmailFile>();
  for (const file of inline) {
    if (file.contentId) byId.set(file.contentId.toLowerCase(), file);
  }
  const counts: Counts = {
    blockedImages: 0,
    trackingPixels: 0,
    blockedStyles: 0,
    blockedOther: 0,
    inlineImages: 0,
  };
  let document = parse(html);
  neutralise(document, byId, counts);
  const { links, linkCount, mismatchedLinks } = collectLinks(document);
  let out = document.body?.innerHTML ?? '';
  for (let round = 0; round < 3; round += 1) {
    document = parse(out);
    if (leftovers(document) === 0)
      return { html: out, ...counts, links, linkCount, mismatchedLinks };
    neutralise(document, byId, { ...counts });
    out = document.body?.innerHTML ?? '';
  }
  for (const image of Array.from(document.querySelectorAll('img'))) image.remove();
  return { html: document.body?.innerHTML ?? '', ...counts, links, linkCount, mismatchedLinks };
}
