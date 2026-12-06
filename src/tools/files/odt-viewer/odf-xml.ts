import { parseXml, type XmlElement, type XmlNode } from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/*
 * Helpers for reading the XML parts of an OpenDocument package. Elements are
 * matched by namespace, not by the prefix a writer happened to choose: each
 * prefix declared on the root is mapped to the conventional one.
 */

const NAMESPACES: Record<string, string> = {
  'urn:oasis:names:tc:opendocument:xmlns:office:1.0': 'office',
  'urn:oasis:names:tc:opendocument:xmlns:style:1.0': 'style',
  'urn:oasis:names:tc:opendocument:xmlns:text:1.0': 'text',
  'urn:oasis:names:tc:opendocument:xmlns:table:1.0': 'table',
  'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0': 'draw',
  'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0': 'fo',
  'urn:oasis:names:tc:opendocument:xmlns:meta:1.0': 'meta',
  'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0': 'svg',
  'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0': 'manifest',
  'http://www.w3.org/1999/xlink': 'xlink',
  'http://purl.org/dc/elements/1.1/': 'dc',
};

export type OdfPart = {
  root: XmlElement;
  /** The element's or attribute's name with the conventional prefix. */
  name: (raw: string) => string;
};

export function parsePart(text: string, part: string): OdfPart {
  const result = parseXml(text);
  if (!result.ok) throw new ToolError(s.badXml(part));
  const { root } = result.document;
  const prefixes = new Map<string, string>();
  for (const attribute of root.attributes) {
    if (!attribute.name.startsWith(code`xmlns:`)) continue;
    const known = NAMESPACES[decodeEntities(attribute.value)];
    if (known) prefixes.set(attribute.name.slice(6), known);
  }
  const name = (raw: string) => {
    const colon = raw.indexOf(':');
    if (colon < 0) return raw;
    const known = prefixes.get(raw.slice(0, colon));
    return known ? code`${known}:${raw.slice(colon + 1)}` : raw;
  };
  return { root, name };
}

export function elementsOf(element: XmlElement): XmlElement[] {
  return element.children.filter((node): node is XmlElement => node.kind === 'element');
}

export function attribute(part: OdfPart, element: XmlElement, wanted: string): string | null {
  for (const item of element.attributes) {
    if (part.name(item.name) === wanted) return decodeEntities(item.value);
  }
  return null;
}

/** The first descendant (depth first) with this name, or null. Iterative, so depth is no risk. */
export function find(part: OdfPart, element: XmlElement, wanted: string): XmlElement | null {
  const stack: XmlElement[] = [element];
  while (stack.length > 0) {
    const current = stack.pop() as XmlElement;
    if (current !== element && part.name(current.name) === wanted) return current;
    const children = elementsOf(current);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push(children[index] as XmlElement);
    }
  }
  return null;
}

/** All text inside an element, with no layout. */
export function plainText(element: XmlElement): string {
  let text = '';
  const stack: XmlNode[] = [element];
  while (stack.length > 0) {
    const node = stack.pop() as XmlNode;
    if (node.kind === 'element') {
      for (let index = node.children.length - 1; index >= 0; index -= 1) {
        stack.push(node.children[index] as XmlNode);
      }
    } else if (node.kind === 'text') text += decodeEntities(node.raw);
    else if (node.kind === 'cdata') text += node.raw.slice(9, -3);
  }
  return text;
}

const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(raw: string): string {
  return raw.replace(
    ENTITY,
    (whole, dec: string | undefined, hexa: string | undefined, named?: string) => {
      if (named) return NAMED[named] ?? whole;
      const point = dec ? Number.parseInt(dec, 10) : Number.parseInt(hexa ?? '', 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    },
  );
}
