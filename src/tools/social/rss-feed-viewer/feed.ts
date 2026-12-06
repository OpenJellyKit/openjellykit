import {
  describeXmlPosition,
  describeXmlProblem,
  parseXml,
  type XmlElement,
  type XmlNode,
} from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/*
 * Reads RSS 2.0, RSS 1.0 (RDF) and Atom 1.0 from text, without a DOM, and
 * checks the fields each format requires. The XML itself is checked by the
 * xml-markup engine; this module only walks the tree it builds.
 */

export type FeedFormat = 'rss2' | 'rss1' | 'atom';
export type Severity = 'error' | 'warning';
/** Where a problem is: the feed or channel (0), or an item by its 1-based position. */
export type Problem = { item: number; severity: Severity; message: string };

export type Enclosure = { url: string; type: string; length: number | null };

export type FeedItem = {
  /** 1-based position in the feed. */
  index: number;
  title: string;
  link: string;
  id: string;
  author: string;
  /** Milliseconds since the epoch, or null when there is no readable date. */
  date: number | null;
  /** Plain text, without markup. */
  summary: string;
  enclosure: Enclosure | null;
};

export type Feed = {
  format: FeedFormat;
  version: string;
  title: string;
  link: string;
  description: string;
  language: string;
  updated: number | null;
  generator: string;
  items: FeedItem[];
  problems: Problem[];
};

const ATOM_NS = 'http://www.w3.org/2005/Atom';

// ---------------------------------------------------------------- text

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function fromCodePoint(cp: number, whole: string): string {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
    ? String.fromCodePoint(cp)
    : whole;
}

/** Replaces the five XML entities and numeric references. Others are left as written. */
export function decodeXmlText(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(
    /&(?:#(\d{1,8})|#x([0-9a-fA-F]{1,8})|([A-Za-z][A-Za-z0-9]{0,31}));/g,
    (whole: string, dec?: string, hex?: string, name?: string) => {
      if (dec !== undefined) return fromCodePoint(Number(dec), whole);
      if (hex !== undefined) return fromCodePoint(parseInt(hex, 16), whole);
      return name !== undefined && Object.hasOwn(XML_ENTITIES, name)
        ? (XML_ENTITIES[name] ?? whole)
        : whole;
    },
  );
}

const HTML_ENTITIES: Record<string, string> = {
  ...XML_ENTITIES,
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
};

const MAX_HTML_CHARS = 20_000;

/**
 * Plain text from the HTML that feeds put in descriptions: tags removed,
 * common entities decoded, white space collapsed. The result is only ever
 * shown as text, never rendered, so a loose reading is safe.
 */
/** Removes everything from each `open` to the next `close` (or to the end), in one pass. */
function cut(text: string, open: string, close: string): string {
  const lower = text.toLowerCase();
  let out = '';
  let from = 0;
  for (;;) {
    const start = lower.indexOf(open, from);
    if (start < 0) return out + text.slice(from);
    out += text.slice(from, start) + ' ';
    const end = lower.indexOf(close, start + open.length);
    if (end < 0) return out;
    from = end + close.length;
  }
}

/**
 * Plain text from the HTML that feeds put in descriptions: tags removed,
 * common entities decoded, white space collapsed. The result is only ever
 * shown as text, never rendered, so a loose reading is safe. Every step is a
 * single pass, so hostile markup cannot make it slow.
 */
export function htmlToText(html: string): string {
  let text = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  text = cut(text, '<!--', '-->');
  text = cut(text, '<script', '</script>');
  text = cut(text, '<style', '</style>');
  return (
    text
      .replace(/<\/?(?:p|div|br|li|h[1-6]|blockquote|tr)\b[^>]*>/gi, ' ')
      // As in HTML, "<" starts a tag only before a letter, "/", "!" or "?"; "a < b" is text.
      .replace(/<[A-Za-z/!?][^>]*>/g, '')
      .replace(
        /&(?:#(\d{1,8})|#x([0-9a-fA-F]{1,8})|([A-Za-z][A-Za-z0-9]{0,31}));/g,
        (whole: string, dec?: string, hex?: string, name?: string) => {
          if (dec !== undefined) return fromCodePoint(Number(dec), whole);
          if (hex !== undefined) return fromCodePoint(parseInt(hex, 16), whole);
          return name !== undefined && Object.hasOwn(HTML_ENTITIES, name)
            ? (HTML_ENTITIES[name] ?? whole)
            : whole;
        },
      )
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** The text content of an element: its text and CDATA, and that of every descendant. */
export function textOf(element: XmlElement): string {
  let out = '';
  const stack: XmlNode[] = [...element.children].reverse();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) break;
    if (node.kind === 'element') {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const child = node.children[i];
        if (child) stack.push(child);
      }
    } else if (node.kind === 'text') out += decodeXmlText(node.raw);
    else if (node.kind === 'cdata') out += node.raw.slice(9, -3);
  }
  return out;
}

// ---------------------------------------------------------------- dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ZONES: Record<string, number> = {
  ut: 0,
  utc: 0,
  gmt: 0,
  z: 0,
  est: -5 * 60,
  edt: -4 * 60,
  cst: -6 * 60,
  cdt: -5 * 60,
  mst: -7 * 60,
  mdt: -6 * 60,
  pst: -8 * 60,
  pdt: -7 * 60,
};

function utc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  offsetMinutes: number,
): number | null {
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 60) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCDate() !== day) return null;
  return (
    Date.UTC(year, month - 1, day, hour, minute, Math.min(second, 59)) - offsetMinutes * 60_000
  );
}

export type ParsedDate = { time: number; noZone: boolean; twoDigitYear: boolean };

/** An RFC 822 (RFC 2822) date as RSS 2.0 uses: "Tue, 03 Dec 2026 09:30:00 GMT". */
export function parseRfc822(value: string): ParsedDate | null {
  const m =
    /^\s*(?:[A-Za-z]{3,9},?\s*)?(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4}|\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:([+-])(\d{2}):?(\d{2})|([A-Za-z]{1,5}))?\s*$/.exec(
      value,
    );
  if (!m) return null;
  const month = MONTHS.indexOf((m[2] ?? '').slice(0, 3).toLowerCase()) + 1;
  if (month === 0) return null;
  let year = Number(m[3]);
  const twoDigitYear = (m[3] ?? '').length === 2;
  if (twoDigitYear) year += year < 50 ? 2000 : 1900;
  let offset = 0;
  let noZone = false;
  if (m[7]) {
    const hours = Number(m[8]);
    const minutes = Number(m[9]);
    if (minutes > 59) return null;
    offset = (m[7] === '-' ? -1 : 1) * (hours * 60 + minutes);
  } else if (m[10]) {
    const zone = m[10].toLowerCase();
    if (!Object.hasOwn(ZONES, zone)) return null;
    offset = ZONES[zone] ?? 0;
  } else {
    noZone = true;
  }
  const time = utc(
    year,
    month,
    Number(m[1]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] ?? 0),
    offset,
  );
  return time === null ? null : { time, noZone, twoDigitYear };
}

/**
 * A W3C date-time (RFC 3339 profile of ISO 8601). Atom requires the full form
 * with seconds and a zone; `strict: false` also takes a date alone or a time
 * without seconds, as RSS 1.0's dc:date allows.
 */
export function parseW3cDate(value: string, strict: boolean): number | null {
  const m =
    /^\s*(\d{4})-(\d{2})-(\d{2})(?:[Tt](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?([Zz]|[+-]\d{2}:\d{2}))?\s*$/.exec(
      value,
    );
  if (!m) return null;
  if (strict && (m[4] === undefined || m[6] === undefined)) return null;
  let offset = 0;
  const zone = m[7];
  if (zone && zone.toLowerCase() !== 'z') {
    const hours = Number(zone.slice(1, 3));
    const minutes = Number(zone.slice(4, 6));
    if (hours > 23 || minutes > 59) return null;
    offset = (zone.startsWith('-') ? -1 : 1) * (hours * 60 + minutes);
  }
  return utc(
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
    Number(m[6] ?? 0),
    offset,
  );
}

// ---------------------------------------------------------------- tree helpers

function elements(parent: XmlElement): XmlElement[] {
  return parent.children.filter((c): c is XmlElement => c.kind === 'element');
}

function child(parent: XmlElement, name: string): XmlElement | undefined {
  return elements(parent).find((c) => c.name === name);
}

function childText(parent: XmlElement, name: string): string {
  const found = child(parent, name);
  return found ? textOf(found).trim() : '';
}

function attr(element: XmlElement, name: string): string | undefined {
  const found = element.attributes.find((a) => a.name === name);
  return found ? decodeXmlText(found.value) : undefined;
}

export function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\/[^\s/?#]+[^\s]*$/i.test(value.trim());
}

// ---------------------------------------------------------------- RSS

type Context = { problems: Problem[] };

function requireField(ctx: Context, item: number, parent: XmlElement, name: string): string {
  const value = childText(parent, name);
  if (!value) ctx.problems.push({ item, severity: 'error', message: s.missingField(name) });
  return value;
}

function checkUrl(ctx: Context, item: number, name: string, value: string): void {
  if (value && !isAbsoluteUrl(value))
    ctx.problems.push({ item, severity: 'warning', message: s.notAbsoluteUrl(name, value) });
}

function rssDate(ctx: Context, item: number, parent: XmlElement, name: string): number | null {
  const raw = childText(parent, name);
  if (!raw) return null;
  const parsed = parseRfc822(raw);
  if (!parsed) {
    ctx.problems.push({ item, severity: 'error', message: s.badRfc822(name, raw) });
    return null;
  }
  if (parsed.noZone) ctx.problems.push({ item, severity: 'warning', message: s.noTimeZone(name) });
  if (parsed.twoDigitYear)
    ctx.problems.push({ item, severity: 'warning', message: s.twoDigitYear(name) });
  return parsed.time;
}

function dcDate(ctx: Context, item: number, parent: XmlElement): number | null {
  const raw = childText(parent, 'dc:date');
  if (!raw) return null;
  const time = parseW3cDate(raw, false);
  if (time === null)
    ctx.problems.push({ item, severity: 'error', message: s.badW3cDate('dc:date', raw) });
  return time;
}

function checkDuplicates(ctx: Context, items: FeedItem[], name: string): void {
  const seen = new Map<string, number>();
  for (const item of items) {
    if (!item.id) continue;
    const first = seen.get(item.id);
    if (first === undefined) seen.set(item.id, item.index);
    else
      ctx.problems.push({
        item: item.index,
        severity: 'warning',
        message: s.duplicateId(name, item.id, first),
      });
  }
}

function readRss2(root: XmlElement, ctx: Context): Feed {
  const version = attr(root, 'version') ?? '';
  if (!version) ctx.problems.push({ item: 0, severity: 'warning', message: s.missingVersion });
  else if (!['2.0', '2.0.1', '0.91', '0.92'].includes(version))
    ctx.problems.push({ item: 0, severity: 'warning', message: s.oddVersion(version) });

  const channels = elements(root).filter((e) => e.name === 'channel');
  const channel = channels[0];
  if (!channel) {
    ctx.problems.push({ item: 0, severity: 'error', message: s.noChannel });
    return emptyFeed('rss2', version || '2.0', ctx);
  }
  if (channels.length > 1)
    ctx.problems.push({ item: 0, severity: 'warning', message: s.manyChannels });

  const title = requireField(ctx, 0, channel, 'title');
  const link = requireField(ctx, 0, channel, 'link');
  checkUrl(ctx, 0, 'link', link);
  const description = htmlToText(requireField(ctx, 0, channel, 'description'));
  const updated = rssDate(ctx, 0, channel, 'lastBuildDate') ?? rssDate(ctx, 0, channel, 'pubDate');

  const items = elements(channel)
    .filter((e) => e.name === 'item')
    .map((el, i): FeedItem => {
      const index = i + 1;
      const itemTitle = childText(el, 'title');
      const rawDescription = childText(el, 'description');
      const encoded = childText(el, 'content:encoded');
      if (!itemTitle && !rawDescription)
        ctx.problems.push({
          item: index,
          severity: 'error',
          message: s.itemNeedsTitleOrDescription,
        });
      const itemLink = childText(el, 'link');
      checkUrl(ctx, index, 'link', itemLink);
      const guidEl = child(el, 'guid');
      const guid = guidEl ? textOf(guidEl).trim() : '';
      if (!guidEl) ctx.problems.push({ item: index, severity: 'warning', message: s.missingGuid });
      else if (guid && (attr(guidEl, 'isPermaLink') ?? 'true') !== 'false' && !isAbsoluteUrl(guid))
        ctx.problems.push({ item: index, severity: 'warning', message: s.guidNotUrl(guid) });
      const date = rssDate(ctx, index, el, 'pubDate') ?? dcDate(ctx, index, el);
      return {
        index,
        title: htmlToText(itemTitle),
        link: itemLink,
        id: guid,
        author: childText(el, 'author') || childText(el, 'dc:creator'),
        date,
        summary: htmlToText(rawDescription || encoded),
        enclosure: readEnclosure(ctx, index, child(el, 'enclosure')),
      };
    });
  checkDuplicates(ctx, items, 'guid');
  if (items.length === 0)
    ctx.problems.push({ item: 0, severity: 'warning', message: s.noItemsWarning });

  return {
    format: 'rss2',
    version: version || '2.0',
    title: htmlToText(title),
    link,
    description,
    language: childText(channel, 'language'),
    updated,
    generator: childText(channel, 'generator'),
    items,
    problems: ctx.problems,
  };
}

function readEnclosure(ctx: Context, index: number, el: XmlElement | undefined): Enclosure | null {
  if (!el) return null;
  const url = attr(el, 'url') ?? '';
  const type = attr(el, 'type') ?? '';
  const lengthText = attr(el, 'length');
  for (const [name, value] of [
    ['url', url],
    ['length', lengthText ?? ''],
    ['type', type],
  ] as const) {
    if (!value.trim())
      ctx.problems.push({ item: index, severity: 'error', message: s.enclosureMissing(name) });
  }
  let length: number | null = null;
  if (lengthText?.trim()) {
    if (/^\s*\d+\s*$/.test(lengthText)) length = Number(lengthText);
    else
      ctx.problems.push({
        item: index,
        severity: 'warning',
        message: s.enclosureBadLength(lengthText),
      });
  }
  checkUrl(ctx, index, 'enclosure', url);
  return { url, type, length };
}

function readRss1(root: XmlElement, ctx: Context): Feed {
  const channel = child(root, 'channel');
  if (!channel) {
    ctx.problems.push({ item: 0, severity: 'error', message: s.noChannel });
    return emptyFeed('rss1', '1.0', ctx);
  }
  const title = requireField(ctx, 0, channel, 'title');
  const link = requireField(ctx, 0, channel, 'link');
  checkUrl(ctx, 0, 'link', link);
  const description = htmlToText(requireField(ctx, 0, channel, 'description'));
  const updated = dcDate(ctx, 0, channel);
  const items = elements(root)
    .filter((e) => e.name === 'item')
    .map((el, i): FeedItem => {
      const index = i + 1;
      const itemTitle = requireField(ctx, index, el, 'title');
      const itemLink = requireField(ctx, index, el, 'link');
      checkUrl(ctx, index, 'link', itemLink);
      return {
        index,
        title: htmlToText(itemTitle),
        link: itemLink,
        id: attr(el, 'rdf:about') ?? itemLink,
        author: childText(el, 'dc:creator'),
        date: dcDate(ctx, index, el),
        summary: htmlToText(childText(el, 'description') || childText(el, 'content:encoded')),
        enclosure: null,
      };
    });
  checkDuplicates(ctx, items, 'rdf:about');
  if (items.length === 0)
    ctx.problems.push({ item: 0, severity: 'warning', message: s.noItemsWarning });
  return {
    format: 'rss1',
    version: '1.0',
    title: htmlToText(title),
    link,
    description,
    language: childText(channel, 'dc:language'),
    updated,
    generator: '',
    items,
    problems: ctx.problems,
  };
}

// ---------------------------------------------------------------- Atom

function atomLinks(el: XmlElement, prefix: string): { rel: string; href: string }[] {
  return elements(el)
    .filter((e) => e.name === code`${prefix}link`)
    .map((e) => ({ rel: attr(e, 'rel') ?? 'alternate', href: (attr(e, 'href') ?? '').trim() }));
}

function atomText(el: XmlElement, name: string): string {
  const found = child(el, name);
  if (!found) return '';
  const type = attr(found, 'type') ?? 'text';
  const text = textOf(found).trim();
  return type === 'html' || type === 'xhtml' ? htmlToText(text) : text.replace(/\s+/g, ' ');
}

function atomDate(
  ctx: Context,
  item: number,
  el: XmlElement,
  name: string,
  local: string,
): number | null {
  const raw = childText(el, name);
  if (!raw) return null;
  const time = parseW3cDate(raw, true);
  if (time === null)
    ctx.problems.push({ item, severity: 'error', message: s.badW3cDate(local, raw) });
  return time;
}

function atomAuthor(ctx: Context, item: number, el: XmlElement, p: string): string {
  const authors = elements(el).filter((e) => e.name === code`${p}author`);
  const names: string[] = [];
  for (const author of authors) {
    const name = childText(author, code`${p}name`);
    if (name) names.push(name.replace(/\s+/g, ' '));
    else ctx.problems.push({ item, severity: 'error', message: s.atomNoName });
  }
  return names.join(', ');
}

function readAtom(root: XmlElement, ctx: Context, prefix: string): Feed {
  const p = prefix ? code`${prefix}:` : '';
  const nsAttr = prefix ? code`xmlns:${prefix}` : 'xmlns';
  if (attr(root, nsAttr) !== ATOM_NS)
    ctx.problems.push({ item: 0, severity: 'warning', message: s.atomNamespace });

  const requireAtom = (item: number, el: XmlElement, local: string): void => {
    if (!childText(el, code`${p}${local}`))
      ctx.problems.push({ item, severity: 'error', message: s.missingField(local) });
  };
  requireAtom(0, root, 'id');
  requireAtom(0, root, 'title');
  requireAtom(0, root, 'updated');
  const updated = atomDate(ctx, 0, root, code`${p}updated`, 'updated');
  const feedAuthor = atomAuthor(ctx, 0, root, p);
  const links = atomLinks(root, p);
  if (!links.some((l) => l.rel === 'self'))
    ctx.problems.push({ item: 0, severity: 'warning', message: s.atomNoSelf });

  let everyEntryHasAuthor = true;
  const items = elements(root)
    .filter((e) => e.name === code`${p}entry`)
    .map((el, i): FeedItem => {
      const index = i + 1;
      requireAtom(index, el, 'id');
      requireAtom(index, el, 'title');
      requireAtom(index, el, 'updated');
      const entryLinks = atomLinks(el, p);
      const alternate = entryLinks.find((l) => l.rel === 'alternate');
      if (!child(el, code`${p}content`) && !alternate)
        ctx.problems.push({ item: index, severity: 'error', message: s.atomEntryNeedsLink });
      const author = atomAuthor(ctx, index, el, p);
      if (!author) everyEntryHasAuthor = false;
      const updatedAt = atomDate(ctx, index, el, code`${p}updated`, 'updated');
      const publishedAt = atomDate(ctx, index, el, code`${p}published`, 'published');
      const enclosureLink = elements(el).find(
        (e) => e.name === code`${p}link` && attr(e, 'rel') === 'enclosure',
      );
      const lengthText = enclosureLink ? attr(enclosureLink, 'length') : undefined;
      return {
        index,
        title: atomText(el, code`${p}title`),
        link: alternate?.href ?? '',
        id: childText(el, code`${p}id`),
        author: author || feedAuthor,
        date: publishedAt ?? updatedAt,
        summary: atomText(el, code`${p}summary`) || atomText(el, code`${p}content`),
        enclosure: enclosureLink
          ? {
              url: (attr(enclosureLink, 'href') ?? '').trim(),
              type: attr(enclosureLink, 'type') ?? '',
              length: lengthText && /^\d+$/.test(lengthText.trim()) ? Number(lengthText) : null,
            }
          : null,
      };
    });
  if (!feedAuthor && (!everyEntryHasAuthor || items.length === 0))
    ctx.problems.push({ item: 0, severity: 'error', message: s.atomNoAuthor });
  checkDuplicates(ctx, items, 'id');
  if (items.length === 0)
    ctx.problems.push({ item: 0, severity: 'warning', message: s.noItemsWarning });

  return {
    format: 'atom',
    version: '1.0',
    title: atomText(root, code`${p}title`),
    link: links.find((l) => l.rel === 'alternate')?.href ?? '',
    description: atomText(root, code`${p}subtitle`),
    language: attr(root, 'xml:lang') ?? '',
    updated,
    generator: childText(root, code`${p}generator`).replace(/\s+/g, ' '),
    items,
    problems: ctx.problems,
  };
}

function emptyFeed(format: FeedFormat, version: string, ctx: Context): Feed {
  return {
    format,
    version,
    title: '',
    link: '',
    description: '',
    language: '',
    updated: null,
    generator: '',
    items: [],
    problems: ctx.problems,
  };
}

/** Reads a feed. Throws a ToolError when the text is not XML or not a feed. */
export function readFeed(text: string): Feed {
  if (text.trim() === '') throw new ToolError(s.empty);
  const parsed = parseXml(text);
  if (!parsed.ok) {
    throw new ToolError(s.notXml(describeXmlProblem(parsed.problem)), {
      detail: describeXmlPosition(parsed.problem),
    });
  }
  const root = parsed.document.root;
  const ctx: Context = { problems: [] };
  const colon = root.name.indexOf(':');
  const local = colon >= 0 ? root.name.slice(colon + 1) : root.name;
  const prefix = colon >= 0 ? root.name.slice(0, colon) : '';
  if (root.name === 'rss') return readRss2(root, ctx);
  if (local === 'RDF') return readRss1(root, ctx);
  if (local === 'feed') return readAtom(root, ctx, prefix);
  throw new ToolError(s.notAFeed(root.name));
}
