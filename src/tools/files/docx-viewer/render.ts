import { isAbortError, isToolError, throwIfAborted, ToolError } from '@/lib/errors';
import {
  absurdSize,
  cleanCss,
  cssReachesOut,
  filterRelationships,
  fontFamilies,
  judgeLink,
  splitSelectors,
  type Relationship,
} from './logic';
import type { Options } from './options';

/** What the renderer did with the parts of a document that point elsewhere. */
export type RenderReport = {
  pages: number;
  webLinks: number;
  blockedLinks: number;
  remote: number;
  altChunks: number;
  removedStyles: number;
};

type ImageLoader = (...args: unknown[]) => Promise<string | null>;

type ParsedDocument = {
  parts?: { rels?: Relationship[] }[];
  loadDocumentImage?: ImageLoader;
  loadNumberingImage?: ImageLoader;
};

/**
 * Stands in for a picture the file does not hold (a linked one, or a broken
 * reference): the renderer would otherwise set the address "null", which a
 * browser asks the site for.
 */
const BLANK_PICTURE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Makes every picture lookup end in a data: address. */
function neverMissing(parsed: ParsedDocument): void {
  for (const key of ['loadDocumentImage', 'loadNumberingImage'] as const) {
    const original = parsed[key];
    if (typeof original !== 'function') continue;
    parsed[key] = async (...args: unknown[]) => {
      const found = await original.apply(parsed, args).catch(() => null);
      return typeof found === 'string' && isPicture(found) ? found : BLANK_PICTURE;
    };
  }
}

/** Elements a document never needs and that could load, run or submit something. */
const REMOVED = new Set([
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'audio',
  'video',
  'source',
  'track',
  'portal',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'foreignobject',
]);

/** Attributes whose value the browser treats as an address. */
const ADDRESSES = new Set([
  'href',
  'xlink:href',
  'src',
  'srcset',
  'poster',
  'action',
  'formaction',
  'background',
  'data',
  'codebase',
  'cite',
  'longdesc',
  'lowsrc',
  'dynsrc',
  'ping',
  'manifest',
  'usemap',
  'profile',
]);

/** The attribute that marks where the pages are put; every rule of the document stays inside it. */
const SCOPE = '[data-docx-view]';

/** Removes each property whose value holds a length no document needs. */
function trimSizes(style: CSSStyleDeclaration): void {
  for (const property of [...style]) {
    if (absurdSize(style.getPropertyValue(property))) style.removeProperty(property);
  }
}

/** Parses CSS into rules without applying it anywhere. */
function parseRules(css: string): CSSRuleList | null {
  try {
    if (typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      return sheet.cssRules;
    }
  } catch {
    // Not constructable here: parse it in a document that is never shown.
  }
  const inert = document.implementation.createHTMLDocument('');
  const style = inert.createElement('style');
  style.textContent = css;
  inert.head.append(style);
  return style.sheet?.cssRules ?? null;
}

/** The families the page's own text is drawn in, which a document's fonts may not replace. */
function pageFonts(): Set<string> {
  const families = new Set<string>();
  if (typeof getComputedStyle !== 'function') return families;
  const root = getComputedStyle(document.documentElement);
  for (const value of [
    getComputedStyle(document.body).fontFamily,
    root.fontFamily,
    root.getPropertyValue('--font-sans'),
    root.getPropertyValue('--font-mono'),
  ]) {
    for (const family of fontFamilies(value ?? '')) families.add(family);
  }
  return families;
}

/**
 * Rewrites a style sheet of the document so that every rule applies only
 * inside the pages. The document's style names, theme colours and font names
 * go into its CSS as they are, so its text can close a rule and open one for
 * the whole site; parsing it and writing each rule back under the pages'
 * container keeps whatever it says inside them. Only style rules, @media and
 * fonts that do not claim the page's own families are kept.
 */
function scopeCss(css: string, reserved: Set<string>): string {
  const write = (rules: CSSRuleList): string => {
    let out = '';
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        const selectors = splitSelectors(rule.selectorText).map((part) => `${SCOPE} ${part}`);
        trimSizes(rule.style);
        if (selectors.length > 0) out += `${selectors.join(', ')} { ${rule.style.cssText} }\n`;
      } else if (rule instanceof CSSMediaRule) {
        out += `@media ${rule.media.mediaText} {\n${write(rule.cssRules)}}\n`;
      } else if (rule instanceof CSSFontFaceRule) {
        const family = fontFamilies(rule.style.getPropertyValue('font-family'));
        if (!family.some((name) => reserved.has(name))) out += `${rule.cssText}\n`;
      }
    }
    return out;
  };
  const rules = parseRules(css);
  return rules ? write(rules) : '';
}

/**
 * Put before every id in the document and every jump to one, so that a
 * bookmark cannot take the id of an element of the page (or a global name in
 * its scripts), and a jump cannot write the tool's own options into the
 * address.
 */
const ID_PREFIX = 'docx-';

/** A jump within the document, pointed at the prefixed id. */
function jump(value: string): string {
  return `#${ID_PREFIX}${value.slice(value.indexOf('#') + 1)}`;
}

function isPicture(value: string): boolean {
  return /^data:image\//i.test(value.trim());
}

/**
 * Makes the rendered document safe to put in the page: links become plain
 * web or email links that open only when chosen (anything else loses its
 * address), and every address, handler and style that could load or run
 * something from outside the file is removed.
 */
export function neutralise(
  root: ParentNode,
): Pick<RenderReport, 'webLinks' | 'blockedLinks' | 'removedStyles'> {
  let webLinks = 0;
  let blockedLinks = 0;
  let removedStyles = 0;
  const reserved = pageFonts();
  for (const element of [...root.querySelectorAll('*')]) {
    const tag = element.localName.toLowerCase();
    if (REMOVED.has(tag)) {
      element.remove();
      continue;
    }
    if (tag === 'style') {
      const css = cleanCss(element.textContent ?? '');
      if (css === null) {
        element.remove();
        removedStyles += 1;
        continue;
      }
      if (css !== element.textContent) removedStyles += 1;
      const scoped = scopeCss(css, reserved);
      // What the browser wrote back is checked again, in case parsing revealed a reference.
      const checked = cleanCss(scoped);
      if (checked === null) {
        element.remove();
        removedStyles += 1;
        continue;
      }
      element.textContent = checked;
    }
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;
      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name);
      } else if (tag === 'a' && name === 'href') {
        const verdict = judgeLink(value);
        if (verdict.kind === 'web' || verdict.kind === 'mail') {
          element.setAttribute('href', verdict.href);
          element.setAttribute('target', '_blank');
          element.setAttribute('rel', 'noopener noreferrer');
          element.setAttribute('title', verdict.href);
          webLinks += 1;
        } else if (verdict.kind === 'blocked') {
          element.removeAttribute(attribute.name);
          blockedLinks += 1;
        } else {
          element.setAttribute('href', jump(value));
        }
      } else if (name === 'id') {
        element.setAttribute('id', `${ID_PREFIX}${value}`);
      } else if (ADDRESSES.has(name) || name.endsWith(':href')) {
        const keep =
          ((tag === 'img' || tag === 'image') && (name === 'src' || name.endsWith('href'))
            ? isPicture(value)
            : false) ||
          (name.endsWith('href') && tag !== 'a' && value.trim().startsWith('#'));
        if (!keep) element.removeAttribute(attribute.name);
        else if (value.trim().startsWith('#')) element.setAttribute(attribute.name, jump(value));
      } else if (name === 'style') {
        const css = cleanCss(value);
        if (css !== value) {
          if (css === null) element.removeAttribute(attribute.name);
          else element.setAttribute('style', css);
          removedStyles += 1;
        }
      } else if (cssReachesOut(value)) {
        // fill="url(https://…)", filter, mask, clip-path and the like.
        element.removeAttribute(attribute.name);
      }
    }
    if (element.hasAttribute('style') && 'style' in element) {
      trimSizes((element as HTMLElement).style);
    }
    if (tag === 'a' && !element.hasAttribute('href')) {
      element.removeAttribute('target');
    }
  }
  return { webLinks, blockedLinks, removedStyles };
}

/** Yields so the browser paints the latest progress before a long synchronous step. */
function paint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Reads a repacked .docx with docx-preview and lays it out as pages, in a
 * detached container, neutralised and ready to be put in the page.
 */
export async function renderDocx(
  bytes: Uint8Array,
  options: Options,
  {
    signal,
    progress,
    labels,
  }: {
    signal?: AbortSignal;
    progress?: (label: string) => void;
    labels: { reading: string; layingOut: string; failed: string };
  },
): Promise<{ nodes: Node[]; report: RenderReport }> {
  try {
    return await layOut(bytes, options, signal, progress, labels);
  } catch (cause) {
    // The renderer fails on what it does not understand with errors written for programmers.
    if (signal?.aborted || isAbortError(cause) || isToolError(cause)) throw cause;
    throw new ToolError(labels.failed, { cause });
  }
}

async function layOut(
  bytes: Uint8Array,
  options: Options,
  signal: AbortSignal | undefined,
  progress: ((label: string) => void) | undefined,
  labels: { reading: string; layingOut: string },
): Promise<{ nodes: Node[]; report: RenderReport }> {
  const { parseAsync, renderDocument } = await import('docx-preview');
  throwIfAborted(signal);
  const settings = {
    // An alternative format chunk is HTML of the document's own, scripts and all.
    renderAltChunks: false,
    // Pictures and fonts as data: addresses, which the page's policy allows for both.
    useBase64URL: true,
    hideWrapperOnPrint: true,
    ignoreLastRenderedPageBreak: options.pageBreaks !== 'saved',
    renderHeaders: options.headersFooters,
    renderFooters: options.headersFooters,
    renderFootnotes: options.notes,
    renderEndnotes: options.notes,
    renderComments: false,
    renderChanges: false,
    experimental: false,
  };

  progress?.(labels.reading);
  await paint();
  throwIfAborted(signal);
  const parsed = (await parseAsync(new Blob([bytes as Uint8Array<ArrayBuffer>]), settings)) as
    ParsedDocument | undefined;
  throwIfAborted(signal);

  if (!parsed) throw new TypeError('docx-preview returned no document');
  neverMissing(parsed);
  let remote = 0;
  let altChunks = 0;
  for (const part of parsed.parts ?? []) {
    if (!part.rels) continue;
    const filtered = filterRelationships(part.rels);
    part.rels = filtered.kept;
    remote += filtered.remote;
    altChunks += filtered.altChunks;
  }

  progress?.(labels.layingOut);
  await paint();
  throwIfAborted(signal);
  const nodes = await renderDocument(parsed, settings);
  throwIfAborted(signal);

  // Detached: nothing in it is drawn, so no style in it can load anything before it is checked.
  const holder = document.createElement('div');
  holder.append(...nodes);
  const found = neutralise(holder);
  return {
    nodes: [...holder.childNodes],
    report: {
      ...found,
      remote,
      altChunks,
      pages: holder.querySelectorAll('section.docx').length,
    },
  };
}
