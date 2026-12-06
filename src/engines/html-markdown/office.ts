/**
 * Turns the HTML that word processors and browsers put on the clipboard into
 * plain semantic HTML: the formatting Word and Google Docs express only with
 * inline styles becomes <strong>, <em> and <del>, Word's paragraph-shaped list
 * items become real nested lists, and their private markup is dropped.
 *
 * Runs on an inert document from DOMParser: nothing in it executes or loads.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

const BOLD = /font-weight\s*:\s*(?:bold|bolder|[6-9]00)\b/i;
const NOT_BOLD = /font-weight\s*:\s*(?:normal|lighter|[1-5]00)\b/i;
const ITALIC = /font-style\s*:\s*italic\b/i;
const STRUCK = /text-decoration(?:-line)?\s*:[^;]*line-through/i;
const WORD_LIST = /mso-list\s*:\s*l\d+\s+level(\d+)/i;
const WORD_LIST_MARKER = /mso-list\s*:\s*ignore/i;
const ORDERED_MARKER = /^\(?[0-9a-z]{1,6}[.)]$/i;
const DROPPED = code`style script meta link title xml template head`.split(' ');
const HEADINGS = code`h1,h2,h3,h4,h5,h6`;
const PRESERVE_SPACES = code`pre,code`;

function parse(html: string): Document {
  if (typeof DOMParser !== 'function') throw new ToolError(s.noParser);
  return new DOMParser().parseFromString(html, 'text/html');
}

function unwrap(element: Element): void {
  element.replaceWith(...Array.from(element.childNodes));
}

function wrapContents(element: Element, tag: string): void {
  const wrapper = element.ownerDocument.createElement(tag);
  wrapper.append(...Array.from(element.childNodes));
  element.append(wrapper);
}

/** The address a Google redirect link points at, or the link itself. */
export function unwrapRedirect(href: string): string {
  const match = /^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(.*)$/i.exec(href);
  if (!match) return href;
  const target = new URLSearchParams(match[1]).get('q');
  return target && /^(?:https?:|mailto:)/i.test(target) ? target : href;
}

function removeComments(doc: Document): void {
  const walker = doc.createTreeWalker(doc.body, 128 /* NodeFilter.SHOW_COMMENT */);
  const comments: Node[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) comments.push(node);
  for (const comment of comments) comment.parentNode?.removeChild(comment);
}

/** Word writes namespaced tags: <o:p> holds only padding, the rest wrap text. */
function dropOfficeTags(doc: Document): void {
  for (const element of Array.from(doc.body.querySelectorAll('*'))) {
    const name = element.tagName.toLowerCase();
    if (DROPPED.includes(name) || name === 'o:p' || name.startsWith('v:')) element.remove();
  }
  for (const element of Array.from(doc.body.querySelectorAll('*'))) {
    if (element.tagName.includes(':')) unwrap(element);
  }
}

function styleOf(element: Element): string {
  return element.getAttribute('style') ?? '';
}

/** Bold, italic and struck text that only a style says is bold, italic or struck. */
function styledToSemantic(doc: Document): void {
  // Google Docs wraps the whole copy in a <b> whose style cancels the bold.
  for (const b of Array.from(doc.body.querySelectorAll('b'))) {
    if (NOT_BOLD.test(styleOf(b))) unwrap(b);
  }
  for (const span of Array.from(doc.body.querySelectorAll('span[style]'))) {
    const style = styleOf(span);
    if (!span.textContent?.trim()) continue;
    if (STRUCK.test(style) && !span.closest('del,s,strike')) wrapContents(span, 'del');
    if (ITALIC.test(style) && !span.closest('em,i')) wrapContents(span, 'em');
    if (BOLD.test(style) && !span.closest(code`strong,b,${HEADINGS}`)) wrapContents(span, 'strong');
  }
}

function listLevel(element: Element): number {
  const match = WORD_LIST.exec(styleOf(element));
  return match ? Math.min(Math.max(Number(match[1]), 1), 9) : 0;
}

/** Word's list items are paragraphs with a level in their style and the bullet written as text. */
function wordListsToLists(doc: Document): void {
  const handled = new Set<Element>();
  for (const first of Array.from(doc.body.querySelectorAll('p'))) {
    if (handled.has(first) || listLevel(first) === 0) continue;
    const run: Element[] = [];
    for (let item: Element | null = first; item && listLevel(item) > 0;) {
      run.push(item);
      handled.add(item);
      item = item.nextElementSibling;
    }
    const parent = first.parentNode;
    if (!parent) continue;
    const stack: { level: number; list: Element }[] = [];
    for (const item of run) {
      const level = listLevel(item);
      let marker = '';
      for (const span of Array.from(item.querySelectorAll('span'))) {
        if (!WORD_LIST_MARKER.test(styleOf(span))) continue;
        marker ||= (span.textContent ?? '').replace(/[\s\u00a0]+/g, '');
        span.remove();
      }
      const tag = ORDERED_MARKER.test(marker) ? 'ol' : 'ul';
      while (stack.length > 0 && (stack.at(-1)?.level ?? 0) > level) stack.pop();
      const top = stack.at(-1);
      if (top && top.level === level && top.list.tagName.toLowerCase() !== tag) stack.pop();
      let current = stack.at(-1);
      if (!current || current.level < level) {
        const list = doc.createElement(tag);
        const host = current?.list.lastElementChild;
        if (host) host.append(list);
        else if (current) current.list.append(list);
        else parent.insertBefore(list, first);
        current = { level, list };
        stack.push(current);
      }
      const li = doc.createElement('li');
      li.append(...Array.from(item.childNodes));
      current.list.append(li);
    }
    for (const item of run) item.remove();
  }
}

function tidyLinksAndSpaces(doc: Document): void {
  for (const a of Array.from(doc.body.querySelectorAll('a'))) {
    const href = a.getAttribute('href');
    if (!href) unwrap(a);
    else a.setAttribute('href', unwrapRedirect(href));
  }
  for (const br of Array.from(doc.body.querySelectorAll('br.Apple-interchange-newline'))) {
    br.remove();
  }
  // Google Docs puts each list item's text in a paragraph, which makes every list loose.
  for (const li of Array.from(doc.body.querySelectorAll('li'))) {
    const paragraphs = Array.from(li.children).filter((child) => child.tagName === 'P');
    if (paragraphs.length === 1 && paragraphs[0]) unwrap(paragraphs[0]);
  }
  for (const p of Array.from(doc.body.querySelectorAll('p.MsoTitle'))) {
    const h1 = doc.createElement('h1');
    h1.append(...Array.from(p.childNodes));
    p.replaceWith(h1);
  }
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest(PRESERVE_SPACES)) continue;
    if (node.nodeValue?.includes('\u00a0')) node.nodeValue = node.nodeValue.replace(/\u00a0/g, ' ');
  }
}

/**
 * Clipboard HTML from Word, Google Docs or a web page, as plain semantic HTML.
 * The result still has to be sanitised before it is shown or converted.
 */
export function tidyPastedHtml(html: string): string {
  const doc = parse(html);
  removeComments(doc);
  dropOfficeTags(doc);
  styledToSemantic(doc);
  wordListsToLists(doc);
  tidyLinksAndSpaces(doc);
  // Styles have been read; left in, the sanitiser would report every one as removed.
  for (const element of Array.from(doc.body.querySelectorAll('[style]'))) {
    element.removeAttribute('style');
  }
  return doc.body.innerHTML;
}
