/**
 * XML and JSON engine: an XML document to a JSON value, and a JSON value to an XML document,
 * under one set of conventions so that the two directions undo each other.
 *
 * Conventions: an element becomes a key holding its content; repeated elements become a list;
 * attributes become keys with a prefix (`@id`) or sit under one `@attributes` key; text that sits
 * beside attributes or child elements goes under a text key (`#text`).
 *
 * XML is checked by the xml-markup engine first, so a document that is not well formed throws its
 * ToolError with a line and column. Only the five predefined entities and character references are
 * expanded; entities a DOCTYPE defines are kept as written and counted, so no document can expand
 * itself into gigabytes. Nesting is limited to xml-markup's MAX_DEPTH in both directions.
 */
import {
  describeXmlPosition,
  describeXmlProblem,
  MAX_DEPTH,
  parseXml,
  type XmlElement,
} from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type AttributeStyle = 'prefix' | 'group' | 'drop';

export type XmlToJsonOptions = {
  attributes: AttributeStyle;
  /** Put before attribute names in `prefix` style. May be empty. */
  prefix: string;
  /** Key for text beside attributes or children. */
  textKey: string;
  /** `compact`: an element holding only text becomes a string. `always`: it becomes an object. */
  text: 'compact' | 'always';
  /** `repeated`: only elements that repeat become lists. `always`: every child element does. */
  arrays: 'repeated' | 'always';
  /** Turn text that is a plain number, true or false into a JSON number or boolean. */
  detectTypes: boolean;
  /** Remove leading and trailing whitespace from text. */
  trim: boolean;
};

export type XmlToJsonResult = {
  value: Record<string, unknown>;
  elements: number;
  /** References to entities a DOCTYPE defines. They are kept as written. */
  customEntities: number;
};

export const GROUP_KEY = '@attributes';

type Bag = Record<string, unknown>;

function bag(): Bag {
  return Object.create(null) as Bag;
}

/** Adds a value under a key, turning a repeated key into a list. */
function put(target: Bag, key: string, value: unknown, forceList: boolean): void {
  if (!Object.prototype.hasOwnProperty.call(target, key)) {
    target[key] = forceList ? [value] : value;
    return;
  }
  // Values converted from XML are never lists themselves, so a list here is one made by repeats.
  const existing = target[key];
  if (Array.isArray(existing)) existing.push(value);
  else target[key] = [existing, value];
}

const PREDEFINED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const REFERENCE = /&(?:#(\d+)|#x([0-9a-fA-F]+)|([^\s&;]+));/g;

/** Expands character references and the predefined entities; counts the rest. */
function decode(raw: string, counter: { custom: number }): string {
  return raw.replace(REFERENCE, (whole, decimal?: string, hex?: string, name?: string) => {
    if (decimal !== undefined) return String.fromCodePoint(Number.parseInt(decimal, 10));
    if (hex !== undefined) return String.fromCodePoint(Number.parseInt(hex, 16));
    const known = name === undefined ? undefined : PREDEFINED[name];
    if (known !== undefined) return known;
    counter.custom++;
    return whole;
  });
}

const PLAIN_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d{1,3})?$/;

/** A JSON number or boolean for text that is one and survives as one; otherwise the text. */
export function typedValue(text: string): string | number | boolean {
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (!PLAIN_NUMBER.test(text) || text === '-0') return text;
  const digits = text
    .replace(/[eE].*$/, '')
    .replace(/[-.]/g, '')
    .replace(/^0+/, '');
  if (digits.length > 15) return text;
  const value = Number(text);
  // 1e-400 is not zero, but it would be read as zero.
  if (value === 0 && digits !== '') return text;
  return Number.isFinite(value) ? value : text;
}

function convertElement(
  element: XmlElement,
  options: XmlToJsonOptions,
  counter: { custom: number; elements: number },
): unknown {
  counter.elements++;
  const scalar = (text: string) => (options.detectTypes ? typedValue(text) : text);
  const out = bag();
  let hasKeys = false;

  if (options.attributes !== 'drop' && element.attributes.length > 0) {
    const target = options.attributes === 'group' ? bag() : out;
    for (const attribute of element.attributes) {
      // Attribute values are normalised as an XML parser does: each line break or tab is a space.
      const normalised = attribute.value.replace(/\r\n?/g, '\n').replace(/[\t\n]/g, ' ');
      const name =
        options.attributes === 'group' ? attribute.name : options.prefix + attribute.name;
      put(target, name, scalar(decode(normalised, counter)), false);
    }
    if (options.attributes === 'group') out[GROUP_KEY] = target;
    hasKeys = true;
  }

  const texts: string[] = [];
  for (const child of element.children) {
    if (child.kind === 'element') {
      put(out, child.name, convertElement(child, options, counter), options.arrays === 'always');
      hasKeys = true;
    } else if (child.kind === 'text') {
      texts.push(decode(child.raw.replace(/\r\n?/g, '\n'), counter));
    } else if (child.kind === 'cdata') {
      texts.push(child.raw.slice('<![CDATA['.length, -']]>'.length).replace(/\r\n?/g, '\n'));
    }
  }

  // Whitespace between child elements is layout, not content.
  const pieces = hasKeys ? texts.filter((text) => /\S/.test(text)) : texts;
  let text = options.trim ? pieces.map((piece) => piece.trim()).join(' ') : pieces.join('');
  if (options.trim) text = text.trim();

  if (!hasKeys && options.text === 'compact') return scalar(text);
  if (text !== '' || (!hasKeys && options.text === 'always')) {
    put(out, options.textKey, scalar(text), false);
  }
  return out;
}

/** Converts an XML document to a JSON value: one key, the root element's name. */
export function xmlToJson(xml: string, options: XmlToJsonOptions): XmlToJsonResult {
  const parsed = parseXml(xml);
  if (!parsed.ok) {
    throw new ToolError(describeXmlProblem(parsed.problem), {
      detail: describeXmlPosition(parsed.problem),
    });
  }
  const counter = { custom: 0, elements: 0 };
  const root = parsed.document.root;
  const value = bag();
  value[root.name] = convertElement(root, options, counter);
  return { value, elements: counter.elements, customEntities: counter.custom };
}

export type JsonToXmlOptions = {
  /** The root element's name when one is needed. */
  root: string;
  /** When the JSON is an object with a single key that holds an object or a value, use that key as the root. */
  unwrap: boolean;
  /** Keys starting with this become attributes. Empty: no key does. */
  prefix: string;
  /** A key whose value becomes the element's text. */
  textKey: string;
  /** The element name for items of a list that has no name of its own. */
  itemName: string;
  indent: '' | '  ' | '    ' | '\t';
  declaration: boolean;
};

export type JsonToXmlResult = {
  xml: string;
  elements: number;
  /** Keys that were not valid XML names and were changed. */
  renamed: number;
  /** Characters XML cannot hold that were replaced with U+FFFD. */
  replacedCharacters: number;
};

// Simplified to the ASCII and common Unicode letters most JSON keys use; anything outside is
// replaced with an underscore so the result is always well formed.
const NAME_START = /[A-Za-z_À-ÖØ-öø-˿Ͱ-ͽͿ-῿‌-‍⁰-↏Ⰰ-⿯、-퟿豈-﷏ﷰ-�]/;
const NAME_REST = /[-.0-9A-Za-z_·À-ÖØ-öø-ͽͿ-῿‌-‍‿-⁀⁰-↏Ⰰ-⿯、-퟿豈-﷏ﷰ-�]/;

/** True when the text is an XML name (without a namespace prefix check). */
export function isXmlName(name: string): boolean {
  if (name === '') return false;
  const chars = [...name];
  return chars.every((char, index) => {
    if (char === ':') return index > 0 && index < chars.length - 1;
    return index === 0 ? NAME_START.test(char) : NAME_REST.test(char);
  });
}

/** A valid XML name made from any text: other characters become underscores. */
export function toXmlName(name: string): string {
  const chars = [...name].map((char) => (NAME_REST.test(char) ? char : '_'));
  const first = chars[0];
  if (first === undefined) return '_';
  // A digit, hyphen or period may follow the first character but not be it.
  if (!NAME_START.test(first)) chars.unshift('_');
  return chars.join('');
}

// XML 1.0 cannot hold control characters other than tab, line feed and carriage return, lone
// surrogates, or U+FFFE and U+FFFF.
const NOT_XML_CHAR =
  /([\uD800-\uDBFF][\uDC00-\uDFFF])|[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/g;

type WriteState = {
  options: JsonToXmlOptions;
  lines: string[];
  elements: number;
  renamed: number;
  replaced: number;
};

function clean(text: string, state: WriteState): string {
  return text.replace(NOT_XML_CHAR, (_match, pair?: string) => {
    if (pair !== undefined) return pair;
    state.replaced++;
    return '\uFFFD';
  });
}

function escapeText(text: string, state: WriteState): string {
  return clean(text, state).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(text: string, state: WriteState): string {
  return clean(text, state)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#9;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;');
}

function scalarText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function elementName(key: string, state: WriteState): string {
  if (isXmlName(key)) return key;
  state.renamed++;
  return toXmlName(key);
}

function isScalar(value: unknown): boolean {
  return value === null || typeof value !== 'object';
}

function writeElement(name: string, value: unknown, depth: number, state: WriteState): void {
  if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep(MAX_DEPTH));
  const { options } = state;
  const pad = options.indent.repeat(depth);
  state.elements++;

  if (Array.isArray(value)) {
    // A list inside a list has no key to repeat, so its items get the item name.
    writeOpen(name, [], pad, state, value.length === 0);
    for (const item of value) writeElement(options.itemName, item, depth + 1, state);
    if (value.length > 0) state.lines.push(`${pad}</${name}>`);
    return;
  }
  if (isScalar(value)) {
    const text = scalarText(value);
    state.lines.push(
      text === '' ? `${pad}<${name}/>` : `${pad}<${name}>${escapeText(text, state)}</${name}>`,
    );
    return;
  }

  const attributes: string[] = [];
  const used = new Set<string>();
  const children: [string, unknown][] = [];
  let text: string | null = null;
  for (const [key, child] of Object.entries(value as Bag)) {
    if (key === options.textKey && isScalar(child)) {
      text = (text ?? '') + scalarText(child);
    } else if (key === GROUP_KEY) {
      if (child === null || typeof child !== 'object' || Array.isArray(child)) {
        throw new ToolError(s.attributeGroupNotObject(key));
      }
      for (const [attribute, attributeValue] of Object.entries(child as Bag)) {
        if (!isScalar(attributeValue)) throw new ToolError(s.attributeNotScalar(attribute));
        attributes.push(attributePair(name, attribute, attributeValue, state, used));
      }
    } else if (
      options.prefix !== '' &&
      key.startsWith(options.prefix) &&
      key.length > options.prefix.length
    ) {
      if (!isScalar(child)) throw new ToolError(s.attributeNotScalar(key));
      attributes.push(attributePair(name, key.slice(options.prefix.length), child, state, used));
    } else {
      children.push([key, child]);
    }
  }

  if (children.length === 0) {
    if (text === null || text === '') {
      writeOpen(name, attributes, pad, state, true);
    } else {
      state.lines.push(
        `${pad}<${name}${attributesText(attributes)}>${escapeText(text, state)}</${name}>`,
      );
    }
    return;
  }
  writeOpen(name, attributes, pad, state, false);
  if (text !== null && text !== '')
    state.lines.push(`${pad}${options.indent}${escapeText(text, state)}`);
  for (const [key, child] of children) {
    const childName = elementName(key, state);
    if (Array.isArray(child)) {
      // A list under a key is the key repeated, which is how repeated elements read back.
      for (const item of child) writeElement(childName, item, depth + 1, state);
    } else {
      writeElement(childName, child, depth + 1, state);
    }
  }
  state.lines.push(`${pad}</${name}>`);
}

function attributePair(
  element: string,
  key: string,
  value: unknown,
  state: WriteState,
  used: Set<string>,
): string {
  const name = elementName(key, state);
  // An element with the same attribute twice is not well-formed XML.
  if (used.has(name)) throw new ToolError(s.duplicateAttribute(name, element));
  used.add(name);
  return `${name}="${escapeAttribute(scalarText(value), state)}"`;
}

function attributesText(attributes: string[]): string {
  return attributes.length === 0 ? '' : ` ${attributes.join(' ')}`;
}

function writeOpen(
  name: string,
  attributes: string[],
  pad: string,
  state: WriteState,
  empty: boolean,
) {
  state.lines.push(`${pad}<${name}${attributesText(attributes)}${empty ? '/>' : '>'}`);
}

const DECLARATION = code`<?xml version="1.0" encoding="UTF-8"?>`;

/** Converts a JSON value to an XML document with a single root element. */
export function jsonToXml(value: unknown, options: JsonToXmlOptions): JsonToXmlResult {
  const state: WriteState = { options, lines: [], elements: 0, renamed: 0, replaced: 0 };
  if (options.declaration) state.lines.push(DECLARATION);

  const entries =
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value as Bag)
      : [];
  const only = entries.length === 1 ? entries[0] : undefined;
  if (options.unwrap && only && !Array.isArray(only[1])) {
    writeElement(elementName(only[0], state), only[1], 0, state);
  } else {
    if (!isXmlName(options.root)) {
      throw new ToolError(s.badRoot(options.root), { detail: s.badRootDetail });
    }
    writeElement(options.root, value, 0, state);
  }
  const separator = options.indent === '' ? '' : '\n';
  return {
    xml: state.lines.join(separator) + separator,
    elements: state.elements,
    renamed: state.renamed,
    replacedCharacters: state.replaced,
  };
}
