import { describeXmlProblem, parseXml } from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Rows listed in the table; the count above it is always the full one. */
export const MAX_ROWS = 250;
/** Matches serialised in the copyable block. */
export const MAX_SERIALISED = 50;
const MAX_VALUE_CHARS = 160;
const MAX_NODE_CHARS = 4000;

// XPathResult constants, written out so the code does not need the global.
const ANY_TYPE = 0;
const NUMBER_TYPE = 1;
const STRING_TYPE = 2;
const BOOLEAN_TYPE = 3;
const ORDERED_NODE_SNAPSHOT_TYPE = 7;

const NCNAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';

export type NodeKind =
  'element' | 'attribute' | 'text' | 'cdata' | 'comment' | 'instruction' | 'document' | 'other';

export type Match = {
  kind: NodeKind;
  /** A location path that selects this node alone, in document order. */
  path: string;
  /** Its string value, whitespace collapsed and shortened for display. */
  value: string;
  /** The node as XML (for an attribute, name="value"). */
  markup: string;
};

export type Outcome =
  | { type: 'nodes'; count: number; matches: Match[] }
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean };

export type Evaluation = {
  outcome: Outcome;
  /** Prefixes the expression may use, with their namespace URIs. */
  namespaces: [string, string][];
  /** The document's default namespace, if it has one. */
  defaultNamespace: string | null;
  /** A prefix declared twice with different URIs: only the first is used. */
  conflicts: string[];
};

function kindOf(node: Node): NodeKind {
  switch (node.nodeType) {
    case 1:
      return 'element';
    case 2:
      return 'attribute';
    case 3:
      return 'text';
    case 4:
      return 'cdata';
    case 7:
      return 'instruction';
    case 8:
      return 'comment';
    case 9:
      return 'document';
    default:
      return 'other';
  }
}

function shorten(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** The element's name as the expression would have to write it. */
function stepName(
  element: Element,
  defaultNs: string | null,
  defaultPrefix: string,
  namespaces: ReadonlyMap<string, string>,
): string {
  const uri = element.namespaceURI;
  if (!element.prefix && uri && uri === defaultNs) {
    return defaultPrefix ? code`${defaultPrefix}:${element.localName}` : element.localName;
  }
  if (!uri || (element.prefix && namespaces.get(element.prefix) === uri)) return element.nodeName;
  // A namespace with no prefix the expression can use, such as a nested default
  // namespace: a bare name would only match elements in no namespace.
  for (const [prefix, bound] of namespaces) {
    if (bound === uri) return code`${prefix}:${element.localName}`;
  }
  const quote = uri.includes("'") ? '"' : "'";
  return code`*[local-name()=${quote}${element.localName}${quote} and namespace-uri()=${quote}${uri}${quote}]`;
}

function position(node: Node, same: (sibling: Node) => boolean): number {
  let index = 1;
  for (let sibling = node.previousSibling; sibling; sibling = sibling.previousSibling) {
    if (same(sibling)) index++;
  }
  return index;
}

function isTextLike(node: Node): boolean {
  return node.nodeType === 3 || node.nodeType === 4;
}

/** A path from the root that selects exactly this node. */
export function locationPath(
  node: Node,
  defaultNs: string | null,
  defaultPrefix: string,
  namespaces: ReadonlyMap<string, string> = new Map(),
): string {
  if (node.nodeType === 9) return '/';
  if (node.nodeType === 2) {
    const attr = node as Attr;
    const owner = attr.ownerElement;
    const base = owner ? locationPath(owner, defaultNs, defaultPrefix, namespaces) : '';
    return code`${base}/@${attr.name}`;
  }
  const parent = node.parentNode;
  const base =
    parent && parent.nodeType !== 9
      ? locationPath(parent, defaultNs, defaultPrefix, namespaces)
      : '';
  let step: string;
  if (node.nodeType === 1) {
    const element = node as Element;
    const name = stepName(element, defaultNs, defaultPrefix, namespaces);
    const index = position(
      node,
      (sibling) =>
        sibling.nodeType === 1 &&
        (sibling as Element).localName === element.localName &&
        (sibling as Element).namespaceURI === element.namespaceURI,
    );
    step = code`${name}[${index}]`;
  } else if (isTextLike(node)) {
    step = code`text()[${position(node, isTextLike)}]`;
  } else if (node.nodeType === 8) {
    step = code`comment()[${position(node, (sibling) => sibling.nodeType === 8)}]`;
  } else if (node.nodeType === 7) {
    const target = (node as ProcessingInstruction).target;
    const index = position(
      node,
      (sibling) => sibling.nodeType === 7 && (sibling as ProcessingInstruction).target === target,
    );
    step = code`processing-instruction('${target}')[${index}]`;
  } else {
    step = 'node()';
  }
  return code`${base}/${step}`;
}

function markupOf(node: Node, serializer: XMLSerializer): string {
  if (node.nodeType === 2) {
    const attr = node as Attr;
    return code`${attr.name}="${attr.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
  }
  if (isTextLike(node)) return node.nodeValue ?? '';
  return serializer.serializeToString(node);
}

function collectNamespaces(doc: Document): {
  map: Map<string, string>;
  defaultNamespace: string | null;
  conflicts: string[];
} {
  const map = new Map<string, string>();
  const conflicts = new Set<string>();
  let defaultNamespace: string | null = null;
  const root = doc.documentElement;
  if (root && !root.prefix && root.namespaceURI) defaultNamespace = root.namespaceURI;
  for (const element of Array.from(doc.getElementsByTagName('*'))) {
    for (const attr of Array.from(element.attributes)) {
      if (attr.namespaceURI !== XMLNS) continue;
      if (attr.prefix === 'xmlns') {
        const known = map.get(attr.localName);
        if (known === undefined) map.set(attr.localName, attr.value);
        else if (known !== attr.value) conflicts.add(attr.localName);
      } else if (attr.name === 'xmlns' && attr.value && defaultNamespace === null) {
        defaultNamespace = attr.value;
      }
    }
  }
  return { map, defaultNamespace, conflicts: [...conflicts] };
}

/**
 * Looks prefixes up in the document's declarations. The xml prefix is bound by
 * definition and never declared, so browsers would otherwise reject xml:lang.
 */
export function namespaceResolver(
  map: ReadonlyMap<string, string>,
): (prefix: string | null) => string | null {
  return (prefix) =>
    prefix ? (map.get(prefix) ?? (prefix === 'xml' ? XML_NAMESPACE : null)) : null;
}

function parseDocument(xml: string): Document {
  const checked = parseXml(xml);
  if (!checked.ok) {
    const { problem } = checked;
    if (problem.code === 'empty') throw new ToolError(s.emptyXml);
    throw new ToolError(s.notWellFormed(problem.line, problem.column), {
      detail: describeXmlProblem(problem),
    });
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  // Browsers report a parse failure as a document holding a <parsererror> element.
  if (doc.getElementsByTagName('parsererror').length > 0 && !xml.includes('parsererror')) {
    throw new ToolError(s.browserRefused);
  }
  return doc;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Evaluates an XPath 1.0 expression against an XML document. */
export function evaluateXPath(xml: string, options: Options): Evaluation {
  const expression = options.expression.trim();
  if (!expression) throw new ToolError(s.emptyExpression);
  const defaultPrefix = options.defaultPrefix.trim();
  if (defaultPrefix && !NCNAME.test(defaultPrefix)) {
    throw new ToolError(s.badPrefix(defaultPrefix));
  }
  if (typeof DOMParser !== 'function' || typeof XMLSerializer !== 'function') {
    throw new ToolError(s.noXPath);
  }
  const doc = parseDocument(xml);
  if (typeof doc.evaluate !== 'function') throw new ToolError(s.noXPath);

  const { map, defaultNamespace, conflicts } = collectNamespaces(doc);
  if (defaultPrefix && defaultNamespace && !map.has(defaultPrefix)) {
    map.set(defaultPrefix, defaultNamespace);
  }
  const resolver = namespaceResolver(map);

  let result: XPathResult;
  try {
    result = doc.evaluate(expression, doc, resolver, ANY_TYPE, null);
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NamespaceError') {
      throw new ToolError(s.unknownPrefix, { detail: messageOf(error) });
    }
    throw new ToolError(s.badExpression, { detail: messageOf(error) });
  }

  let outcome: Outcome;
  if (result.resultType === NUMBER_TYPE) {
    outcome = { type: 'number', value: result.numberValue };
  } else if (result.resultType === STRING_TYPE) {
    outcome = { type: 'string', value: result.stringValue };
  } else if (result.resultType === BOOLEAN_TYPE) {
    outcome = { type: 'boolean', value: result.booleanValue };
  } else {
    const snapshot = doc.evaluate(expression, doc, resolver, ORDERED_NODE_SNAPSHOT_TYPE, null);
    const count = snapshot.snapshotLength;
    const serializer = new XMLSerializer();
    const matches: Match[] = [];
    const listed = Math.min(count, MAX_ROWS);
    for (let i = 0; i < listed; i++) {
      const node = snapshot.snapshotItem(i);
      if (!node) continue;
      const markup = i < MAX_SERIALISED ? shorten(markupOf(node, serializer), MAX_NODE_CHARS) : '';
      matches.push({
        kind: kindOf(node),
        path: locationPath(
          node,
          defaultNamespace,
          map.has(defaultPrefix) ? defaultPrefix : '',
          map,
        ),
        value: shorten(collapse(node.textContent ?? ''), MAX_VALUE_CHARS),
        markup,
      });
    }
    outcome = { type: 'nodes', count, matches };
  }

  return {
    outcome,
    namespaces: [...map.entries()],
    defaultNamespace,
    conflicts,
  };
}

/** XPath's own spelling of a number: NaN and Infinity as the language writes them. */
export function formatXPathNumber(value: number): string {
  if (Number.isNaN(value)) return code`NaN`;
  if (value === Infinity) return code`Infinity`;
  if (value === -Infinity) return code`-Infinity`;
  return String(value);
}

function kindLabel(kind: NodeKind): string {
  switch (kind) {
    case 'element':
      return s.kindElement;
    case 'attribute':
      return s.kindAttribute;
    case 'text':
      return s.kindText;
    case 'cdata':
      return s.kindCdata;
    case 'comment':
      return s.kindComment;
    case 'instruction':
      return s.kindInstruction;
    case 'document':
      return s.kindDocument;
    default:
      return s.kindOther;
  }
}

function typeLabel(type: 'number' | 'string' | 'boolean'): string {
  return type === 'number' ? s.typeNumber : type === 'string' ? s.typeString : s.typeBoolean;
}

export function inspect(xml: string, options: Options): Readout {
  const evaluation = evaluateXPath(xml, options);
  const { outcome } = evaluation;
  const sections: ReadoutSection[] = [];
  let summary: Readout['summary'];

  if (outcome.type === 'nodes') {
    summary =
      outcome.count === 0
        ? { tone: 'warn', text: s.noMatches }
        : { tone: 'ok', text: s.matched(outcome.count) };
    if (outcome.count > 0) {
      sections.push({
        kind: 'table',
        title: s.matchesTitle,
        columns: [s.colIndex, s.colKind, s.colPath, s.colValue],
        rows: outcome.matches.map((match, i) => [
          formatNumber(i + 1, 0),
          kindLabel(match.kind),
          match.path,
          match.value,
        ]),
        numeric: [0],
      });
      if (outcome.count > outcome.matches.length) {
        sections.push({
          kind: 'note',
          tone: 'info',
          text: s.truncated(outcome.matches.length, outcome.count),
        });
      }
      const serialised = outcome.matches.slice(0, MAX_SERIALISED).map((match) => match.markup);
      sections.push({
        kind: 'code',
        title: outcome.count > MAX_SERIALISED ? s.markupFirst(MAX_SERIALISED) : s.markupTitle,
        text: serialised.join('\n'),
        wrap: true,
      });
    }
  } else {
    const value =
      outcome.type === 'number'
        ? formatXPathNumber(outcome.value)
        : outcome.type === 'boolean'
          ? String(outcome.value)
          : outcome.value;
    summary = { tone: 'ok', text: s.scalar(typeLabel(outcome.type)) };
    sections.push({
      kind: 'rows',
      rows: [
        { label: s.resultType, value: typeLabel(outcome.type) },
        { label: s.resultValue, value, mono: true, copy: true },
      ],
    });
  }

  if (
    outcome.type === 'nodes' &&
    outcome.count === 0 &&
    evaluation.defaultNamespace &&
    !options.expression.includes(':')
  ) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: options.defaultPrefix.trim()
        ? s.defaultNamespaceHint(options.defaultPrefix.trim())
        : s.defaultNamespaceNoPrefix,
    });
  }
  if (evaluation.namespaces.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.namespacesTitle,
      rows: evaluation.namespaces.map(([prefix, uri]) => ({
        label: prefix,
        value: uri,
        mono: true,
      })),
    });
  }
  if (evaluation.conflicts.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.conflicts(evaluation.conflicts.join(', ')),
    });
  }
  return { summary, sections };
}
