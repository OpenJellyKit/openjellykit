import {
  attributeOf,
  decodeXmlEntities,
  intrinsicSize,
  isSvgRoot,
  parseViewBox,
  readRootTag,
  type IntrinsicSize,
} from '@/engines/svg-document';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { byteLength } from '@/lib/text';
import { s } from './strings';

export type Severity = 'danger' | 'warn' | 'info';

export type FindingKind =
  | 'script'
  | 'handler'
  | 'scriptUrl'
  | 'htmlUrl'
  | 'embed'
  | 'foreignObject'
  | 'external'
  | 'styleImport'
  | 'styleUrl'
  | 'stylesheetPi'
  | 'animatedLink'
  | 'entity'
  | 'externalDtd'
  | 'link';

export type Finding = { kind: FindingKind; severity: Severity; where: string; value: string };

export type SvgReport = {
  root: {
    name: string;
    width?: string;
    height?: string;
    viewBox?: string;
    preserveAspectRatio?: string;
    xmlns?: string;
  };
  size: IntrinsicSize;
  bytes: number;
  elementCount: number;
  maxDepth: number;
  /** Tag name and count, most frequent first. */
  tags: [string, number][];
  ids: number;
  comments: number;
  embeddedImages: number;
  textElements: number;
  editorElements: number;
  findings: Finding[];
};

const SEVERITY: Record<FindingKind, Severity> = {
  script: 'danger',
  handler: 'danger',
  scriptUrl: 'danger',
  htmlUrl: 'danger',
  embed: 'danger',
  foreignObject: 'warn',
  external: 'warn',
  styleImport: 'warn',
  styleUrl: 'warn',
  stylesheetPi: 'warn',
  animatedLink: 'warn',
  entity: 'warn',
  externalDtd: 'info',
  link: 'info',
};

const EMBED_TAGS = new Set(['iframe', 'embed', 'object', 'frame', 'frameset', 'applet']);
const REFERENCE_ATTRIBUTES = new Set(['href', 'src']);
const ANIMATION_TAGS = new Set(['set', 'animate']);
const EDITOR_PREFIXES = ['inkscape:', 'sodipodi:', 'sketch:', 'i:', 'x:', 'ns0:', 'serif:'];
const MAX_VALUE = 80;
const NAME_GUARD = '$';
const MAX_TAG_ROWS = 60;
const MAX_FINDING_ROWS = 100;

/** fast-xml-parser's ordered output: one key per node, attributes under ':@'. */
type XmlNode = Record<string, unknown>;

function localName(name: string): string {
  const colon = name.lastIndexOf(':');
  return (colon === -1 ? name : name.slice(colon + 1)).toLowerCase();
}

function shorten(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  const chars = [...flat];
  return chars.length > MAX_VALUE ? `${chars.slice(0, MAX_VALUE - 1).join('')}…` : flat;
}

/** Browsers ignore ASCII whitespace and control characters inside a URL's scheme. */
function schemeOf(value: string): string {
  const compact = value.replace(/[\u0000- ]/g, '').toLowerCase();
  const match = /^([a-z][a-z0-9+.-]*):/.exec(compact);
  return match?.[1] ?? '';
}

function isScriptUrl(value: string): boolean {
  const scheme = schemeOf(value);
  return scheme === 'javascript' || scheme === 'vbscript';
}

function isHtmlDataUrl(value: string): boolean {
  const compact = value.replace(/[\u0000- ]/g, '').toLowerCase();
  return /^data:(text\/html|application\/xhtml\+xml)/.test(compact);
}

/** A reference that makes the browser fetch something outside this document. */
function isExternal(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return false;
  const scheme = schemeOf(trimmed);
  return scheme !== 'data' && scheme !== 'javascript' && scheme !== 'vbscript';
}

/** Every url(…) in a piece of CSS or a presentation attribute that is not a fragment or data URL. */
function externalCssUrls(css: string): string[] {
  const found: string[] = [];
  for (const match of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
    const target = match[2] ?? '';
    if (isExternal(target)) found.push(target);
  }
  return found;
}

function cssImports(css: string): string[] {
  return [...css.matchAll(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1/gi)].map((m) => m[2] ?? '');
}

function textOf(children: unknown): string {
  if (!Array.isArray(children)) return '';
  let out = '';
  for (const child of children as XmlNode[]) {
    const text = child['#text'];
    if (typeof text === 'string' || typeof text === 'number') out += String(text);
    const cdata = child['#cdata'];
    if (cdata !== undefined) out += textOf(cdata);
  }
  return out;
}

/** The parser applies the transform twice to some tags, so every leading guard goes. */
function unguard(name: string): string {
  let start = 0;
  while (name.startsWith(NAME_GUARD, start)) start += NAME_GUARD.length;
  return name.slice(start);
}

/** The node's key in the parser's output, and the XML name it stands for. */
function nodeName(node: XmlNode): { key: string; name: string } | undefined {
  for (const key of Object.keys(node)) if (key !== ':@') return { key, name: unguard(key) };
  return undefined;
}

function attributesOf(node: XmlNode): [string, string][] {
  const attrs = node[':@'];
  if (!attrs || typeof attrs !== 'object') return [];
  return Object.entries(attrs as Record<string, unknown>).map(([name, value]) => [
    unguard(name),
    decodeXmlEntities(typeof value === 'string' ? value : String(value ?? '')),
  ]);
}

function doctypeFindings(text: string): Finding[] {
  const findings: Finding[] = [];
  const doctype = /<!DOCTYPE[\s\S]*?(?:\[[\s\S]*?\]\s*)?>/i.exec(text)?.[0];
  if (!doctype) return findings;
  const entities = doctype.match(/<!ENTITY/gi)?.length ?? 0;
  if (entities > 0) {
    findings.push({
      kind: 'entity',
      severity: SEVERITY.entity,
      where: s.doctype,
      value: shorten(doctype),
    });
  }
  const system = /\b(?:SYSTEM|PUBLIC)\s+(?:(['"])[^'"]*\1\s+)?(['"])([^'"]*)\2/i.exec(doctype);
  if (system?.[3]) {
    findings.push({
      kind: 'externalDtd',
      severity: SEVERITY.externalDtd,
      where: s.doctype,
      value: shorten(system[3]),
    });
  }
  return findings;
}

function add(findings: Finding[], kind: FindingKind, where: string, value: string) {
  findings.push({ kind, severity: SEVERITY[kind], where, value: shorten(value) });
}

/**
 * Parses an SVG document and gathers the facts the report shows. Runs in a
 * worker: parsing several megabytes takes longer than a frame.
 */
export async function analyzeSvg(text: string): Promise<SvgReport> {
  const root = readRootTag(text);
  if (!isSvgRoot(root)) throw new ToolError(s.notSvgRoot(root.name));

  const { XMLParser, XMLValidator } = await import('fast-xml-parser');
  const valid = XMLValidator.validate(text, { allowBooleanAttributes: true });
  if (valid !== true) {
    throw new ToolError(s.invalidXml, {
      detail: s.xmlProblem(valid.err.line, valid.err.col, valid.err.msg),
    });
  }

  let document: XmlNode[];
  try {
    const parser = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: false,
      attributeNamePrefix: '',
      allowBooleanAttributes: true,
      parseAttributeValue: false,
      parseTagValue: false,
      trimValues: false,
      // Entities stay as written: expanding a doctype's entities is how a file inflates itself.
      processEntities: false,
      commentPropName: '#comment',
      cdataPropName: '#cdata',
      ignorePiTags: false,
      // The parser refuses names such as __proto__ outright, which would let a file hide from
      // this report. A prefix no XML name can contain keeps every name, and is stripped below.
      transformTagName: (name: string) => `${NAME_GUARD}${name}`,
      transformAttributeName: (name: string) => `${NAME_GUARD}${name}`,
    });
    document = parser.parse(text) as XmlNode[];
  } catch (cause) {
    throw new ToolError(s.tooComplex, { cause });
  }

  const findings: Finding[] = doctypeFindings(text);
  const tags = new Map<string, number>();
  let elementCount = 0;
  let maxDepth = 0;
  let ids = 0;
  let comments = 0;
  let embeddedImages = 0;
  let textElements = 0;
  let editorElements = 0;

  // Iterative, so that deep nesting cannot overflow the stack here.
  const stack: { nodes: XmlNode[]; depth: number }[] = [{ nodes: document, depth: 0 }];
  while (stack.length > 0) {
    const { nodes, depth } = stack.pop()!;
    for (const node of nodes) {
      const named = nodeName(node);
      if (named === undefined) continue;
      const { key, name } = named;
      if (name === '#text' || name === '#cdata') continue;
      if (name === '#comment') {
        comments++;
        continue;
      }
      const attributes = attributesOf(node);
      if (name.startsWith('?')) {
        if (name.toLowerCase() === '?xml-stylesheet') {
          const href = attributes.find(([n]) => n === 'href')?.[1] ?? '';
          if (isExternal(href)) add(findings, 'stylesheetPi', name.slice(1), href);
        }
        continue;
      }

      elementCount++;
      maxDepth = Math.max(maxDepth, depth + 1);
      tags.set(name, (tags.get(name) ?? 0) + 1);
      const local = localName(name);
      const where = `<${name}>`;
      if (EDITOR_PREFIXES.some((prefix) => name.startsWith(prefix)) || local === 'metadata') {
        editorElements++;
      }
      if (local === 'text') textElements++;
      if (local === 'script') add(findings, 'script', where, textOf(node[key]) || name);
      if (EMBED_TAGS.has(local)) add(findings, 'embed', where, name);
      if (local === 'foreignobject') add(findings, 'foreignObject', where, name);
      if (local === 'style') {
        const css = textOf(node[key]);
        const importList = cssImports(css);
        const imports = new Set(importList);
        for (const target of importList) add(findings, 'styleImport', where, target);
        for (const target of externalCssUrls(css)) {
          if (!imports.has(target)) add(findings, 'styleUrl', where, target);
        }
      }

      for (const [attr, value] of attributes) {
        const attrLocal = localName(attr);
        const at = `${where} ${attr}`;
        if (attr === 'id' && value !== '') ids++;
        if (/^on[a-z]/i.test(attr)) add(findings, 'handler', at, value);
        else if (
          isScriptUrl(value) ||
          // An animation can switch a link to any entry of its semicolon-separated list.
          (ANIMATION_TAGS.has(local) && attr === 'values' && value.split(';').some(isScriptUrl))
        ) {
          add(findings, 'scriptUrl', at, value);
        } else if (isHtmlDataUrl(value) && REFERENCE_ATTRIBUTES.has(attrLocal)) {
          add(findings, 'htmlUrl', at, value);
        } else if (REFERENCE_ATTRIBUTES.has(attrLocal)) {
          if (local === 'image' && schemeOf(value) === 'data') embeddedImages++;
          if (isExternal(value)) add(findings, local === 'a' ? 'link' : 'external', at, value);
        } else if (attr === 'style' || value.includes('url(')) {
          for (const target of externalCssUrls(value)) add(findings, 'styleUrl', at, target);
        }
        if (
          ANIMATION_TAGS.has(local) &&
          attr === 'attributeName' &&
          REFERENCE_ATTRIBUTES.has(localName(value))
        ) {
          add(findings, 'animatedLink', where, value);
        }
      }

      const children = node[key];
      if (Array.isArray(children) && children.length > 0) {
        stack.push({ nodes: children as XmlNode[], depth: depth + 1 });
      }
    }
  }

  const order: Record<Severity, number> = { danger: 0, warn: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    root: {
      name: root.name,
      width: attributeOf(root, 'width'),
      height: attributeOf(root, 'height'),
      viewBox: attributeOf(root, 'viewBox'),
      preserveAspectRatio: attributeOf(root, 'preserveAspectRatio'),
      xmlns: attributeOf(root, 'xmlns'),
    },
    size: intrinsicSize(root),
    bytes: byteLength(text),
    elementCount,
    maxDepth,
    tags: [...tags].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    ids,
    comments,
    embeddedImages,
    textElements,
    editorElements,
    findings,
  };
}

const KIND_LABEL: Record<FindingKind, string> = {
  script: s.kindScript,
  handler: s.kindHandler,
  scriptUrl: s.kindScriptUrl,
  htmlUrl: s.kindHtmlUrl,
  embed: s.kindEmbed,
  foreignObject: s.kindForeignObject,
  external: s.kindExternal,
  styleImport: s.kindStyleImport,
  styleUrl: s.kindStyleUrl,
  stylesheetPi: s.kindStylesheetPi,
  animatedLink: s.kindAnimatedLink,
  entity: s.kindEntity,
  externalDtd: s.kindExternalDtd,
  link: s.kindLink,
};

const SEVERITY_LABEL: Record<Severity, string> = {
  danger: s.severityDanger,
  warn: s.severityWarn,
  info: s.severityInfo,
};

const SOURCE_HINT: Record<IntrinsicSize['source'], string> = {
  attributes: s.fromAttributes,
  mixed: s.fromMixed,
  viewBox: s.fromViewBox,
  default: s.fromDefault,
};

function summaryOf(findings: Finding[]): { tone: Tone; text: string } {
  if (findings.length === 0) return { tone: 'ok', text: s.safeSummary };
  if (findings.some((f) => f.severity === 'danger')) {
    return { tone: 'danger', text: s.dangerSummary(findings.length) };
  }
  if (findings.some((f) => f.severity === 'warn')) {
    return { tone: 'warn', text: s.warnSummary(findings.length) };
  }
  return { tone: 'info', text: s.infoSummary(findings.length) };
}

function dimension(value: number): string {
  return formatNumber(value, 2);
}

export function reportReadout(report: SvgReport): Readout {
  const { root } = report;
  const viewBoxValid = parseViewBox(root.viewBox) !== null;
  const rootRows: ReadoutRow[] = [
    { label: s.width, value: root.width ?? s.notSet, mono: true },
    { label: s.height, value: root.height ?? s.notSet, mono: true },
    {
      label: s.viewBox,
      value: root.viewBox ?? s.notSet,
      mono: true,
      ...(root.viewBox !== undefined && !viewBoxValid
        ? { tone: 'warn' as const, hint: s.invalidViewBox }
        : {}),
    },
    { label: s.preserveAspectRatio, value: root.preserveAspectRatio ?? s.notSet, mono: true },
    {
      label: s.namespace,
      value: root.xmlns ?? s.notSet,
      mono: true,
      ...(root.name === 'svg' && root.xmlns === undefined
        ? { tone: 'warn' as const, hint: s.noNamespace }
        : {}),
    },
  ];

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.renderedSize,
          value: s.sizePx(dimension(report.size.width), dimension(report.size.height)),
          hint: SOURCE_HINT[report.size.source],
        },
        { label: s.elements, value: formatNumber(report.elementCount, 0) },
        { label: s.depth, value: formatNumber(report.maxDepth, 0) },
        { label: s.fileSize, value: formatBytes(report.bytes) },
      ],
    },
  ];

  if (report.findings.length > 0) {
    const shown = report.findings.slice(0, MAX_FINDING_ROWS);
    sections.push({
      kind: 'table',
      title: s.findingsTitle,
      columns: [s.severityColumn, s.whatColumn, s.whereColumn, s.valueColumn],
      rows: shown.map((f) => [SEVERITY_LABEL[f.severity], KIND_LABEL[f.kind], f.where, f.value]),
    });
    if (report.findings.length > shown.length) {
      sections.push({
        kind: 'note',
        tone: 'neutral',
        text: s.moreFindings(report.findings.length - shown.length),
      });
    }
    sections.push({ kind: 'note', tone: 'info', text: s.findingsNote });
  }

  sections.push(
    { kind: 'rows', title: s.rootTitle, rows: rootRows },
    {
      kind: 'rows',
      title: s.contentsTitle,
      rows: [
        { label: s.ids, value: formatNumber(report.ids, 0) },
        { label: s.comments, value: formatNumber(report.comments, 0) },
        { label: s.embeddedImages, value: formatNumber(report.embeddedImages, 0) },
        { label: s.textRuns, value: formatNumber(report.textElements, 0) },
        {
          label: s.editorData,
          value: formatNumber(report.editorElements, 0),
          hint: s.editorDataHint,
        },
      ],
    },
    {
      kind: 'table',
      title: s.elementsTitle,
      columns: [s.tagColumn, s.countColumn],
      rows: report.tags.slice(0, MAX_TAG_ROWS).map(([tag, count]) => [tag, formatNumber(count, 0)]),
      numeric: [1],
    },
  );
  if (report.tags.length > MAX_TAG_ROWS) {
    sections.push({
      kind: 'note',
      tone: 'neutral',
      text: s.moreTags(report.tags.length - MAX_TAG_ROWS),
    });
  }

  return { summary: summaryOf(report.findings), sections };
}

/** What crosses the worker boundary: a ToolError's detail would otherwise be lost there. */
export type AnalyzeOutcome =
  { ok: true; report: SvgReport } | { ok: false; message: string; detail?: string };

export async function analyzeInWorker(text: string): Promise<AnalyzeOutcome> {
  try {
    return { ok: true, report: await analyzeSvg(text) };
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, message: error.message, detail: error.detail };
    }
    throw error;
  }
}

export function reportFromOutcome(outcome: AnalyzeOutcome): SvgReport {
  if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
  return outcome.report;
}
