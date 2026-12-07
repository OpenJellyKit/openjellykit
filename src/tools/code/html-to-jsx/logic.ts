import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export const MAX_DEPTH = 500;
const INDENT = '  ';
const LINE_WIDTH = 100;

type Attribute = { name: string; value: string | null };
type ElementNode = {
  type: 'element';
  name: string;
  attrs: Attribute[];
  children: Node[];
};
type TextNode = { type: 'text'; value: string };
type CommentNode = { type: 'comment'; value: string };
type Node = ElementNode | TextNode | CommentNode;

const set = (words: string) => new Set(words.split(' '));

/** A lookup that ignores what every object inherits, so a tag named "constructor" finds nothing. */
function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

const VOID = set(code`area base br col embed hr img input keygen link meta param source track wbr`);
/** Elements whose content is not markup. */
const RAW = set(code`script style`);
/** Elements a browser shows inline by default, so whitespace beside them is a visible space. */
const INLINE = set(
  code`a abbr b bdi bdo br button cite code data del dfn em i img input ins kbd label mark meter output picture progress q s samp select small span strong sub sup svg textarea time u var video wbr`,
);
const BLOCK_CLOSES_P = set(
  code`address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre section table ul`,
);
/** An opening tag that implicitly ends an open element of these names. */
const IMPLIED_END: Record<string, Set<string>> = {
  li: set(code`li`),
  dt: set(code`dt dd`),
  dd: set(code`dt dd`),
  tr: set(code`tr td th`),
  td: set(code`td th`),
  th: set(code`td th`),
  option: set(code`option`),
  optgroup: set(code`option optgroup`),
  thead: set(code`tbody tfoot tr td th`),
  tbody: set(code`thead tbody tfoot tr td th`),
  tfoot: set(code`thead tbody tr td th`),
};

/** HTML attribute names whose React name is not a plain camel-casing of them. */
const ATTRIBUTE_NAMES: Record<string, string> = {
  class: code`className`,
  for: code`htmlFor`,
  'accept-charset': code`acceptCharset`,
  'http-equiv': code`httpEquiv`,
  accesskey: code`accessKey`,
  allowfullscreen: code`allowFullScreen`,
  autocapitalize: code`autoCapitalize`,
  autocomplete: code`autoComplete`,
  autofocus: code`autoFocus`,
  autoplay: code`autoPlay`,
  cellpadding: code`cellPadding`,
  cellspacing: code`cellSpacing`,
  charset: code`charSet`,
  colspan: code`colSpan`,
  contenteditable: code`contentEditable`,
  controlslist: code`controlsList`,
  crossorigin: code`crossOrigin`,
  datetime: code`dateTime`,
  enctype: code`encType`,
  enterkeyhint: code`enterKeyHint`,
  fetchpriority: code`fetchPriority`,
  formaction: code`formAction`,
  formenctype: code`formEncType`,
  formmethod: code`formMethod`,
  formnovalidate: code`formNoValidate`,
  formtarget: code`formTarget`,
  frameborder: code`frameBorder`,
  hreflang: code`hrefLang`,
  inputmode: code`inputMode`,
  ismap: code`isMap`,
  itemid: code`itemID`,
  itemprop: code`itemProp`,
  itemref: code`itemRef`,
  itemscope: code`itemScope`,
  itemtype: code`itemType`,
  marginheight: code`marginHeight`,
  marginwidth: code`marginWidth`,
  maxlength: code`maxLength`,
  minlength: code`minLength`,
  nomodule: code`noModule`,
  novalidate: code`noValidate`,
  playsinline: code`playsInline`,
  popovertarget: code`popoverTarget`,
  popovertargetaction: code`popoverTargetAction`,
  readonly: code`readOnly`,
  referrerpolicy: code`referrerPolicy`,
  rowspan: code`rowSpan`,
  spellcheck: code`spellCheck`,
  srcdoc: code`srcDoc`,
  srclang: code`srcLang`,
  srcset: code`srcSet`,
  tabindex: code`tabIndex`,
  usemap: code`useMap`,
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  middot: '·',
  bull: '•',
  times: '×',
  euro: '€',
};

/** Decodes numeric references and the common named ones; others are left as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith('#')) {
      const value =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      const valid = value > 0 && value <= 0x10ffff && (value < 0xd800 || value > 0xdfff);
      return valid ? String.fromCodePoint(value) : '\ufffd';
    }
    return own(ENTITIES, body) ?? whole;
  });
}

// ─── Parsing ────────────────────────────────────────────────────────────────

const TAG_NAME_RE = /[^\s/>]+/y;
const ATTR_NAME_RE = /[^\s"'>/=]+/y;
const UNQUOTED_ATTR_RE = /[^\s>]*/y;
const RAW_CLOSE_RE: Record<string, RegExp> = {
  script: /<\/script[\s>/]/gi,
  style: /<\/style[\s>/]/gi,
  textarea: /<\/textarea[\s>/]/gi,
  title: /<\/title[\s>/]/gi,
};

/** Builds a tree from HTML the way a forgiving reader would: unclosed tags close at their parent's end. */
export function parseHtml(html: string): ElementNode {
  const root: ElementNode = { type: 'element', name: '', attrs: [], children: [] };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1] ?? root;
  let at = 0;
  const length = html.length;

  const pushText = (value: string) => {
    if (value === '') return;
    const parent = top();
    const last = parent.children[parent.children.length - 1];
    if (last?.type === 'text') last.value += value;
    else parent.children.push({ type: 'text', value });
  };

  while (at < length) {
    const lt = html.indexOf('<', at);
    if (lt < 0) {
      pushText(html.slice(at));
      break;
    }
    const next = html[lt + 1] ?? '';
    if (html.startsWith('<!--', lt)) {
      pushText(html.slice(at, lt));
      const end = html.indexOf('-->', lt + 4);
      top().children.push({ type: 'comment', value: html.slice(lt + 4, end < 0 ? length : end) });
      at = end < 0 ? length : end + 3;
      continue;
    }
    if (next === '!' || next === '?') {
      // A doctype or a processing instruction: nothing to carry into JSX.
      pushText(html.slice(at, lt));
      const end = html.indexOf('>', lt);
      at = end < 0 ? length : end + 1;
      continue;
    }
    if (next === '/' && /[a-z]/i.test(html[lt + 2] ?? '')) {
      pushText(html.slice(at, lt));
      const end = html.indexOf('>', lt);
      TAG_NAME_RE.lastIndex = lt + 2;
      const name = TAG_NAME_RE.exec(html)?.[0] ?? '';
      at = end < 0 ? length : end + 1;
      const lower = name.toLowerCase();
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index]?.name.toLowerCase() === lower) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    if (!/[a-z]/i.test(next)) {
      // A "<" that starts no tag is text.
      pushText(html.slice(at, lt + 1));
      at = lt + 1;
      continue;
    }

    pushText(html.slice(at, lt));
    let index = lt + 1;
    TAG_NAME_RE.lastIndex = index;
    const written = TAG_NAME_RE.exec(html)?.[0] ?? '';
    index += written.length;
    // HTML tag names ignore case, but JSX reads a capitalised one as a component. No HTML or
    // SVG element starts with a capital, so those are lower-cased; linearGradient keeps its case.
    const name = /^[A-Z]/.test(written) ? written.toLowerCase() : written;
    const attrs: Attribute[] = [];
    let selfClosing = false;
    while (index < length) {
      while (index < length && /\s/.test(html[index] ?? '')) index += 1;
      const character = html[index];
      if (character === undefined) break;
      if (character === '>') {
        index += 1;
        break;
      }
      if (character === '/') {
        index += 1;
        if (html[index] === '>') {
          selfClosing = true;
          index += 1;
          break;
        }
        continue;
      }
      ATTR_NAME_RE.lastIndex = index;
      const attrName = ATTR_NAME_RE.exec(html)?.[0] ?? character;
      index += attrName.length;
      let cursor = index;
      while (cursor < length && /\s/.test(html[cursor] ?? '')) cursor += 1;
      let value: string | null = null;
      if (html[cursor] === '=') {
        cursor += 1;
        while (cursor < length && /\s/.test(html[cursor] ?? '')) cursor += 1;
        const quote = html[cursor];
        if (quote === '"' || quote === "'") {
          const close = html.indexOf(quote, cursor + 1);
          const end = close < 0 ? length : close;
          value = html.slice(cursor + 1, end);
          cursor = end + 1;
        } else {
          UNQUOTED_ATTR_RE.lastIndex = cursor;
          const raw = UNQUOTED_ATTR_RE.exec(html)?.[0] ?? '';
          value = raw;
          cursor += raw.length;
        }
        index = cursor;
      }
      if (!attrs.some((attr) => attr.name.toLowerCase() === attrName.toLowerCase())) {
        attrs.push({ name: attrName, value });
      }
    }
    at = index;

    const lower = name.toLowerCase();
    for (;;) {
      const open = top();
      if (open === root) break;
      const openLower = open.name.toLowerCase();
      const implied =
        (openLower === 'p' && BLOCK_CLOSES_P.has(lower)) ||
        (own(IMPLIED_END, lower)?.has(openLower) ?? false);
      if (!implied) break;
      stack.pop();
    }
    const element: ElementNode = { type: 'element', name, attrs, children: [] };
    top().children.push(element);
    if (selfClosing || VOID.has(lower)) continue;
    const closePattern = own(RAW_CLOSE_RE, lower);
    if (closePattern) {
      closePattern.lastIndex = at;
      const match = closePattern.exec(html);
      const content = match ? html.slice(at, match.index) : html.slice(at);
      if (content !== '') element.children.push({ type: 'text', value: content });
      if (match) {
        const end = html.indexOf('>', match.index);
        at = end < 0 ? length : end + 1;
      } else {
        at = length;
      }
      continue;
    }
    if (stack.length > MAX_DEPTH) throw new ToolError(s.tooDeep(MAX_DEPTH));
    stack.push(element);
  }
  return root;
}

// ─── Attributes ─────────────────────────────────────────────────────────────

function camelCase(name: string): string {
  return name.replace(/[-:]+([a-z0-9])/gi, (_, letter: string) => letter.toUpperCase());
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

function jsString(text: string): string {
  return `'${text.replace(/[\\']/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
}

/** Splits a declaration list on semicolons that are not inside quotes or brackets. */
function declarations(style: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let index = 0; index < style.length; index += 1) {
    const character = style[index];
    if (quote) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = '';
    } else if (character === '"' || character === "'") quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')') depth = Math.max(0, depth - 1);
    else if (character === ';' && depth === 0) {
      parts.push(style.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(style.slice(start));
  return parts;
}

function styleKey(property: string): string {
  if (property.startsWith('--')) return jsString(property);
  const lower = property.toLowerCase();
  // -ms- prefixes stay lower case in React; the others are capitalised.
  if (lower.startsWith('-ms-')) return camelCase(lower.slice(1));
  if (lower.startsWith('-')) {
    const camel = camelCase(lower.slice(1));
    return camel.charAt(0).toUpperCase() + camel.slice(1);
  }
  const key = camelCase(lower);
  return IDENTIFIER.test(key) ? key : jsString(key);
}

/** "color: red; font-size: 2em" → "{{ color: 'red', fontSize: '2em' }}". */
export function styleObject(style: string): string | null {
  const entries: string[] = [];
  for (const declaration of declarations(decodeEntities(style))) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (property === '' || value === '') continue;
    entries.push(`${styleKey(property)}: ${jsString(value)}`);
  }
  if (entries.length === 0) return null;
  return `{{ ${entries.join(', ')} }}`;
}

function attributeValue(value: string): string {
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  return `{${jsString(decodeEntities(value))}}`;
}

type Context = { options: Options; removed: Set<string>; dropped: Set<string> };

const DEFAULT_VALUE_ELEMENTS = set(code`input select`);

function convertAttributes(element: ElementNode, context: Context): string {
  const parts: string[] = [];
  const elementName = element.name.toLowerCase();
  const type = element.attrs.find((attr) => attr.name.toLowerCase() === 'type')?.value ?? '';
  const isButtonLike = /^(button|submit|reset|hidden|image)$/i.test(type);
  for (const { name, value } of element.attrs) {
    const lower = name.toLowerCase();
    if (/^on[a-z]+$/.test(lower)) {
      context.removed.add(lower);
      continue;
    }
    if (lower === 'style') {
      const object = value === null ? null : styleObject(value);
      if (object) parts.push(code`style=${object}`);
      continue;
    }
    let jsxName =
      own(ATTRIBUTE_NAMES, lower) ??
      (lower.startsWith('data-') || lower.startsWith('aria-')
        ? lower
        : // An all-capitals name (ID, BGCOLOR) is old HTML, not an SVG name like viewBox.
          camelCase(name === name.toUpperCase() ? lower : name));
    // Template bindings such as @click, :class or (tap) are not names JSX can hold.
    if (!/^[A-Za-z_]/.test(name) || !/^[A-Za-z_$][\w$-]*$/.test(jsxName)) {
      context.dropped.add(name);
      continue;
    }
    if (context.options.uncontrolled) {
      if (lower === 'value' && DEFAULT_VALUE_ELEMENTS.has(elementName) && !isButtonLike) {
        jsxName = code`defaultValue`;
      } else if (lower === 'checked' && elementName === 'input') {
        jsxName = code`defaultChecked`;
      }
    }
    parts.push(value === null ? jsxName : `${jsxName}=${attributeValue(value)}`);
  }
  return parts.length === 0 ? '' : ` ${parts.join(' ')}`;
}

// ─── Printing ───────────────────────────────────────────────────────────────

function escapeText(text: string): string {
  return text.replace(/[{}<>]/g, (character) => {
    if (character === '{') return '&#123;';
    if (character === '}') return '&#125;';
    return character === '<' ? '&lt;' : '&gt;';
  });
}

const collapse = (text: string) => text.replace(/[ \t\n\r\f]+/g, ' ');

function isInlineNode(node: Node): boolean {
  if (node.type === 'text') return true;
  if (node.type === 'comment') return false;
  const lower = node.name.toLowerCase();
  if (!INLINE.has(lower) || lower === 'textarea') return false;
  return node.children.every(isInlineNode);
}

function templateLiteral(text: string): string {
  return `{\`${text.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${')}\`}`;
}

function commentLine(text: string): string {
  return `{/* ${text.trim().replace(/\*\//g, '* /')} */}`;
}

/** Prints an element on one line; `preserve` keeps whitespace exactly, as <pre> needs. */
function printInline(element: ElementNode, context: Context, preserve: boolean): string {
  const attrs = convertAttributes(element, context);
  if (element.children.length === 0) return `<${element.name}${attrs} />`;
  const inner = element.children
    .map((child) => {
      if (child.type === 'text') {
        return preserve
          ? `{${JSON.stringify(decodeEntities(child.value))}}`
          : escapeText(collapse(child.value));
      }
      if (child.type === 'comment')
        return context.options.keepComments ? commentLine(child.value) : '';
      return printInline(child, context, preserve);
    })
    .join('');
  return `<${element.name}${attrs}>${inner}</${element.name}>`;
}

function printElement(element: ElementNode, indent: string, context: Context): string[] {
  const lower = element.name.toLowerCase();
  if (lower === 'textarea') {
    const text = element.children
      .map((child) => (child.type === 'text' ? child.value : ''))
      .join('');
    const withoutLead = decodeEntities(text.replace(/^\r?\n/, ''));
    const copy: ElementNode = { ...element, children: [] };
    const attrs = convertAttributes(copy, context);
    const value = withoutLead === '' ? '' : code` defaultValue={${JSON.stringify(withoutLead)}}`;
    return [`${indent}<${element.name}${attrs}${value} />`];
  }
  if (RAW.has(lower)) {
    const attrs = convertAttributes(element, context);
    const text = element.children
      .map((child) => (child.type === 'text' ? child.value : ''))
      .join('');
    if (text.trim() === '') return [`${indent}<${element.name}${attrs} />`];
    return [`${indent}<${element.name}${attrs}>${templateLiteral(text)}</${element.name}>`];
  }
  if (lower === 'pre') return [`${indent}${printInline(element, context, true)}`];
  const attrs = convertAttributes(element, context);
  const open = `<${element.name}${attrs}`;
  const childLines = printChildren(element.children, indent + INDENT, context);
  if (childLines.length === 0) return [`${indent}${open} />`];
  const close = `</${element.name}>`;
  if (childLines.length === 1) {
    const single = `${indent}${open}>${(childLines[0] ?? '').trim()}${close}`;
    if (single.length <= LINE_WIDTH) return [single];
  }
  return [`${indent}${open}>`, ...childLines, `${indent}${close}`];
}

function printChildren(children: Node[], indent: string, context: Context): string[] {
  const lines: string[] = [];
  let run = '';
  const flush = () => {
    const text = run.trim();
    if (text !== '') lines.push(indent + text);
    run = '';
  };
  for (const child of children) {
    if (child.type === 'text') {
      run += escapeText(collapse(child.value));
    } else if (child.type === 'comment') {
      if (!context.options.keepComments) continue;
      // Inside running text, a line break would cost the spaces around the comment.
      if (run.trim() !== '') {
        run += commentLine(child.value);
        continue;
      }
      flush();
      lines.push(indent + commentLine(child.value));
    } else if (isInlineNode(child)) {
      run += printInline(child, context, false);
    } else {
      flush();
      for (const line of printElement(child, indent, context)) lines.push(line);
    }
  }
  flush();
  return lines;
}

export type JsxResult = { output: string; removedHandlers: string[]; removedAttributes: string[] };

/** Converts an HTML snippet into JSX, optionally wrapped in a function component. */
export function htmlToJsx(html: string, options: Options): JsxResult {
  const name = options.componentName.trim();
  if (options.wrap === 'component' && !/^[A-Z][\w$]*$/.test(name)) {
    throw new ToolError(s.badComponentName(name));
  }
  if (html.trim() === '') return { output: '', removedHandlers: [], removedAttributes: [] };
  const root = parseHtml(html);
  const context: Context = { options, removed: new Set(), dropped: new Set() };
  const meaningful = root.children.filter(
    (child) =>
      child.type === 'element' ||
      (child.type === 'text' && child.value.trim() !== '') ||
      (child.type === 'comment' && options.keepComments),
  );
  const base = options.wrap === 'component' ? INDENT.repeat(2) : '';
  let lines: string[];
  const only = meaningful[0];
  if (meaningful.length === 1 && only?.type === 'element') {
    lines = printElement(only, base, context);
  } else if (meaningful.length === 0) {
    lines = [];
  } else {
    lines = [`${base}<>`, ...printChildren(root.children, base + INDENT, context), `${base}</>`];
  }
  let output = lines.join('\n');
  if (options.wrap === 'component') {
    const body = lines.length === 0 ? code`  return null;` : code`  return (\n${output}\n  );`;
    output = code`export default function ${name}() {\n${body}\n}`;
  }
  return {
    output: output === '' ? '' : `${output}\n`,
    removedHandlers: [...context.removed],
    removedAttributes: [...context.dropped],
  };
}
