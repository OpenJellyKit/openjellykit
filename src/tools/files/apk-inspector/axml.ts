import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  Chunks,
  RES_STRING_POOL,
  RES_XML,
  RES_XML_END_ELEMENT,
  RES_XML_RESOURCE_MAP,
  RES_XML_START_ELEMENT,
  RES_XML_START_NAMESPACE,
  StringPool,
  TYPE_STRING,
  formatValue,
} from './res-chunks';
import { s } from './strings';

/** An attribute of compiled XML, with its typed value kept for resolving references. */
export type XmlAttribute = {
  /** Namespace prefix ("android"), or "" for none. */
  prefix: string;
  name: string;
  /** Android attribute resource id from the resource map, or 0. */
  resourceId: number;
  dataType: number;
  data: number;
  /** The value as text. */
  value: string;
};

export type XmlElement = {
  name: string;
  depth: number;
  attributes: XmlAttribute[];
  children: XmlElement[];
};

/** Names of framework attributes, for files whose attribute names were stripped by an obfuscator. */
const ANDROID_ATTRIBUTES: Record<number, string> = {
  0x01010001: 'label',
  0x01010002: 'icon',
  0x01010003: 'name',
  0x0101000f: 'debuggable',
  0x01010010: 'exported',
  0x01010018: 'authorities',
  0x0101020c: 'minSdkVersion',
  0x0101021b: 'versionCode',
  0x0101021c: 'versionName',
  0x01010270: 'targetSdkVersion',
  0x01010271: 'maxSdkVersion',
  0x0101028e: 'required',
  0x01010280: 'allowBackup',
  0x010104ec: 'usesCleartextTraffic',
  0x01010572: 'compileSdkVersion',
  0x01010573: 'compileSdkVersionCodename',
};

const ANDROID_NS = 'http://schemas.android.com/apk/res/android';
const MAX_DEPTH = 512;
const MAX_ELEMENTS = 200_000;

/** Decodes Android's compiled (binary) XML into an element tree. */
export function parseBinaryXml(bytes: Uint8Array): XmlElement {
  const c = new Chunks(bytes);
  const top = c.header(0);
  if (top.type !== RES_XML || top.headerSize < 8) throw new ToolError(s.manifestNotBinary);
  const end = Math.min(top.size || c.length, c.length);

  let strings: StringPool | null = null;
  let resourceIds: number[] = [];
  const prefixes = new Map<string, string>();
  const root: XmlElement = { name: '', depth: -1, attributes: [], children: [] };
  const stack: XmlElement[] = [root];
  let elements = 0;

  let at = top.headerSize;
  while (at + 8 <= end) {
    const { type, headerSize, size } = c.header(at);
    if (size < 8 || at + size > end) break;
    if (type === RES_STRING_POOL) {
      strings = new StringPool(c, at);
    } else if (type === RES_XML_RESOURCE_MAP) {
      resourceIds = [];
      for (let p = at + headerSize; p + 4 <= at + size; p += 4) resourceIds.push(c.u32(p));
    } else if (type === RES_XML_START_NAMESPACE && strings) {
      prefixes.set(strings.get(c.u32(at + 20)), strings.get(c.u32(at + 16)));
    } else if (type === RES_XML_START_ELEMENT && strings) {
      if (stack.length > MAX_DEPTH || ++elements > MAX_ELEMENTS)
        throw new ToolError(s.manifestTooLarge);
      const pool = strings;
      const name = pool.get(c.u32(at + 20));
      const attrStart = c.u16(at + 24);
      const attrSize = c.u16(at + 26) || 20;
      const attrCount = c.u16(at + 28);
      const attributes: XmlAttribute[] = [];
      for (let index = 0; index < attrCount; index++) {
        const a = at + 16 + attrStart + index * attrSize;
        if (!c.has(a, 20)) break;
        const nsIndex = c.u32(a);
        const nameIndex = c.u32(a + 4);
        const rawIndex = c.u32(a + 8);
        const dataType = c.u8(a + 15);
        const data = c.u32(a + 16);
        const resourceId = resourceIds[nameIndex] ?? 0;
        const namespace = nsIndex === 0xffffffff ? '' : pool.get(nsIndex);
        const attrName =
          pool.get(nameIndex) || ANDROID_ATTRIBUTES[resourceId] || `attr_${nameIndex}`;
        const raw = rawIndex === 0xffffffff ? null : pool.get(rawIndex);
        attributes.push({
          prefix: namespace
            ? (prefixes.get(namespace) ?? (namespace === ANDROID_NS ? 'android' : ''))
            : '',
          name: attrName,
          resourceId,
          dataType,
          data,
          value: formatValue(dataType, data, pool, dataType === TYPE_STRING ? raw : null),
        });
      }
      const parent = stack[stack.length - 1] as XmlElement;
      const element: XmlElement = { name, depth: stack.length - 1, attributes, children: [] };
      parent.children.push(element);
      stack.push(element);
    } else if (type === RES_XML_END_ELEMENT) {
      if (stack.length > 1) stack.pop();
    }
    at += size;
  }

  const first = root.children[0];
  if (!first) throw new ToolError(s.manifestEmpty);
  return first;
}

/** The value of an attribute by name, in the android namespace or none. */
export function attr(element: XmlElement, name: string): XmlAttribute | undefined {
  return element.attributes.find((item) => item.name === name);
}

/** All descendants with the given element name, in document order. */
export function findAll(element: XmlElement, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (node: XmlElement) => {
    for (const child of node.children) {
      if (child.name === name) out.push(child);
      walk(child);
    }
  };
  walk(element);
  return out;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The tree written back out as ordinary XML text, two spaces per level. */
export function toXmlText(
  element: XmlElement,
  resolve: (attribute: XmlAttribute) => string,
): string {
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  const walk = (node: XmlElement, depth: number) => {
    const pad = '  '.repeat(depth);
    const attrs = node.attributes.map((item) => {
      const name = item.prefix ? `${item.prefix}:${item.name}` : item.name;
      return `${name}="${escapeXml(resolve(item))}"`;
    });
    if (depth === 0) attrs.unshift(code`xmlns:android="${ANDROID_NS}"`);
    const open = attrs.length > 0 ? `<${node.name} ${attrs.join(' ')}` : `<${node.name}`;
    if (node.children.length === 0) {
      lines.push(`${pad}${open} />`);
      return;
    }
    lines.push(`${pad}${open}>`);
    for (const child of node.children) walk(child, depth + 1);
    lines.push(`${pad}</${node.name}>`);
  };
  walk(element, 0);
  return lines.join('\n');
}
