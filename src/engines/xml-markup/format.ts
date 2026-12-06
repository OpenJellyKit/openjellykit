import type { XmlDocument, XmlElement, XmlNode } from './parse';

export type XmlLayout = {
  /** 'pretty' puts each element on its own line; 'minify' removes the whitespace between tags. */
  mode: 'pretty' | 'minify';
  /** The string for one level of indentation. Ignored when minifying. */
  indent: string;
  keepComments: boolean;
};

/*
 * Only whitespace that sits between tags is changed. An element that holds
 * text (or CDATA) next to its children is written exactly as it was, because
 * there the whitespace may be part of the content; so is anything under
 * xml:space="preserve".
 */

function isBlank(node: XmlNode): boolean {
  return node.kind === 'text' && /^[ \t\r\n]*$/.test(node.raw);
}

function hasContent(element: XmlElement): boolean {
  return element.children.some(
    (child) => child.kind === 'cdata' || (child.kind === 'text' && !isBlank(child)),
  );
}

function startTag(element: XmlElement): string {
  const attributes = element.attributes
    .map((attribute) => ` ${attribute.name}=${attribute.quote}${attribute.value}${attribute.quote}`)
    .join('');
  return `<${element.name}${attributes}${element.selfClosing ? '/>' : '>'}`;
}

function preserves(element: XmlElement, inherited: boolean): boolean {
  const space = element.attributes.find((attribute) => attribute.name === 'xml:space');
  if (space === undefined) return inherited;
  return space.value === 'preserve';
}

/** The element's content written as it was, minus comments when they are dropped. */
function verbatim(source: string, element: XmlElement, layout: XmlLayout): string {
  if (layout.keepComments) {
    const open = startTag(element);
    if (element.selfClosing) return open;
    return `${open}${innerSource(source, element)}</${element.name}>`;
  }
  if (element.selfClosing) return startTag(element);
  const inner = element.children
    .filter((child) => child.kind !== 'comment')
    .map((child) => (child.kind === 'element' ? verbatim(source, child, layout) : child.raw))
    .join('');
  return `${startTag(element)}${inner}</${element.name}>`;
}

function innerSource(source: string, element: XmlElement): string {
  return source.slice(element.contentStart, element.contentEnd);
}

export function layoutXml(source: string, document: XmlDocument, layout: XmlLayout): string {
  const out: string[] = [];
  const pretty = layout.mode === 'pretty';
  const newline = pretty ? '\n' : '';
  const pad = (depth: number) => (pretty ? layout.indent.repeat(depth) : '');

  const write = (node: XmlNode, depth: number, preserve: boolean) => {
    if (node.kind === 'text') return;
    if (node.kind === 'comment' && !layout.keepComments) return;
    if (node.kind !== 'element') {
      out.push(pad(depth), node.raw, newline);
      return;
    }
    const keep = preserves(node, preserve);
    if (node.selfClosing || keep || hasContent(node)) {
      out.push(pad(depth), verbatim(source, node, layout), newline);
      return;
    }
    const children = node.children.filter(
      (child) => !isBlank(child) && (layout.keepComments || child.kind !== 'comment'),
    );
    if (children.length === 0) {
      out.push(pad(depth), startTag(node), `</${node.name}>`, newline);
      return;
    }
    out.push(pad(depth), startTag(node), newline);
    for (const child of children) write(child, depth + 1, keep);
    out.push(pad(depth), `</${node.name}>`, newline);
  };

  for (const node of document.nodes) write(node, 0, false);
  const text = out.join('');
  return pretty ? `${text.replace(/\n$/, '')}\n` : text;
}
