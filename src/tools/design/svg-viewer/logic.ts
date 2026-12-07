import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { byteLength } from '@/lib/text';
import { s } from './strings';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
/** What a browser draws an SVG image at when it states no size of its own. */
const DEFAULT_SIZE = { width: 300, height: 150 } as const;
const ABSOLUTE = /^\s*((?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(?:\s*px)?\s*$/i;
const EXTERNAL = /^\s*(?:https?:)?\/\//i;
const STYLE_URL = /url\(\s*['"]?\s*(?:https?:)?\/\//i;
const PROLOG_OR_ROOT = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>|<svg\b/g;

export type SvgInfo = {
  /** The SVG text as it should be drawn: the input, with xmlns added if it was missing. */
  source: string;
  bytes: number;
  width: number;
  height: number;
  /** True when the size came from width and height or viewBox, not the browser default. */
  sized: boolean;
  viewBox: string | null;
  widthAttr: string | null;
  heightAttr: string | null;
  elements: number;
  scripts: number;
  handlers: number;
  scriptLinks: number;
  external: number;
  foreignObjects: number;
  embeddedImages: number;
  addedNamespace: boolean;
};

function parse(text: string): Document {
  return new DOMParser().parseFromString(text, 'image/svg+xml');
}

function parseError(doc: Document): string | null {
  const error = doc.getElementsByTagName('parsererror')[0];
  if (!error) return null;
  // Engines word their parser errors differently; the first line is the useful one.
  const line = (error.textContent ?? '').trim().split('\n')[0] ?? '';
  return line.slice(0, 200);
}

function length(value: string | null): number | null {
  if (value === null) return null;
  const match = ABSOLUTE.exec(value);
  const number = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

function viewBoxSize(value: string | null): { width: number; height: number } | null {
  if (!value) return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [, , width, height] = parts as [number, number, number, number];
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Checks well-formedness without the browser's parser, which in Firefox writes
 * every error to the console as the person types.
 */
async function checkWellFormed(text: string): Promise<void> {
  const { XMLValidator } = await import('fast-xml-parser');
  const result = XMLValidator.validate(text);
  if (result !== true)
    throw new ToolError(s.notWellFormed, {
      detail: s.parseProblem(result.err.line, result.err.col, result.err.msg),
    });
}

export async function inspectSvg(input: string): Promise<SvgInfo> {
  const text = input.replace(/^﻿/, '');
  if (!text.trim()) throw new ToolError(s.empty);
  await checkWellFormed(text);
  let doc = parse(text);
  const problem = parseError(doc);
  if (problem) throw new ToolError(s.notWellFormed, { detail: problem });

  let source = text;
  let addedNamespace = false;
  let root = doc.documentElement;
  if (root.localName !== 'svg') throw new ToolError(s.notSvg(root.localName));
  if (root.namespaceURI !== SVG_NS) {
    // Without the namespace an <img> shows nothing at all; adding it is what an editor would do.
    // The root is the first <svg outside the comments, declarations and doctype that may precede it.
    let done = false;
    source = text.replace(PROLOG_OR_ROOT, (match) => {
      if (done || match !== '<svg') return match;
      done = true;
      return code`<svg xmlns="${SVG_NS}"`;
    });
    doc = parse(source);
    const again = parseError(doc);
    if (again) throw new ToolError(s.notWellFormed, { detail: again });
    root = doc.documentElement;
    addedNamespace = true;
  }

  const all = Array.from(doc.getElementsByTagName('*'));
  let handlers = 0;
  let scriptLinks = 0;
  let external = 0;
  let embeddedImages = 0;
  for (const element of all) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.localName.toLowerCase();
      const value = attribute.value;
      if (name.startsWith('on')) handlers++;
      if (name === 'href' || name === 'src') {
        if (/^\s*javascript:/i.test(value)) scriptLinks++;
        else if (EXTERNAL.test(value)) external++;
      }
      if (name === 'style' && STYLE_URL.test(value)) external++;
    }
    if (element.localName === 'image') {
      const href = element.getAttribute('href') ?? element.getAttributeNS(XLINK_NS, 'href') ?? '';
      if (/^\s*data:/i.test(href)) embeddedImages++;
    }
    if (element.localName === 'style' && STYLE_URL.test(element.textContent ?? '')) external++;
  }

  const widthAttr = root.getAttribute('width');
  const heightAttr = root.getAttribute('height');
  const viewBox = root.getAttribute('viewBox');
  const box = viewBoxSize(viewBox);
  let width = length(widthAttr);
  let height = length(heightAttr);
  // A missing side follows the viewBox's aspect ratio, as browsers do.
  if (box && width && !height) height = (width * box.height) / box.width;
  if (box && height && !width) width = (height * box.width) / box.height;
  const sized = Boolean((width && height) || box);
  if (!width || !height) {
    width = box?.width ?? DEFAULT_SIZE.width;
    height = box?.height ?? DEFAULT_SIZE.height;
  }

  return {
    source,
    bytes: byteLength(text),
    width,
    height,
    sized,
    viewBox,
    widthAttr,
    heightAttr,
    elements: all.length,
    scripts: all.filter((element) => element.localName === 'script').length,
    handlers,
    scriptLinks,
    external,
    foreignObjects: all.filter((element) => element.localName === 'foreignObject').length,
    embeddedImages,
    addedNamespace,
  };
}

/**
 * A data: address for the drawing. A data: document has an origin of its own,
 * so even if someone opens the image in a tab of its own, its scripts cannot
 * reach this site, as they could from a blob: address.
 */
export function svgDataUrl(source: string): string {
  return code`data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}

function round(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function svgReadout(info: SvgInfo): Readout {
  const active = info.scripts + info.handlers + info.scriptLinks;
  const notes: Readout['sections'] = [];
  if (active)
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.activeContent(info.scripts, info.handlers + info.scriptLinks),
    });
  if (info.external)
    notes.push({ kind: 'note', tone: 'warn', text: s.externalContent(info.external) });
  if (info.foreignObjects)
    notes.push({ kind: 'note', tone: 'info', text: s.foreignObjects(info.foreignObjects) });
  if (info.addedNamespace) notes.push({ kind: 'note', tone: 'info', text: s.addedNamespace });
  if (!info.sized) notes.push({ kind: 'note', tone: 'info', text: s.noSize });

  return {
    summary: {
      tone: active || info.external ? 'warn' : 'ok',
      text: s.summary(round(info.width), round(info.height), info.elements),
    },
    sections: [
      {
        kind: 'rows',
        rows: [
          { label: s.size, value: s.dimensions(round(info.width), round(info.height)), mono: true },
          { label: s.widthAttr, value: info.widthAttr ?? s.notSet, mono: true },
          { label: s.heightAttr, value: info.heightAttr ?? s.notSet, mono: true },
          { label: s.viewBox, value: info.viewBox ?? s.notSet, mono: true },
          { label: s.fileSize, value: formatBytes(info.bytes) },
          { label: s.elements, value: String(info.elements) },
          {
            label: s.scripts,
            value: String(info.scripts),
            tone: info.scripts ? 'warn' : 'neutral',
          },
          {
            label: s.handlers,
            value: String(info.handlers + info.scriptLinks),
            tone: info.handlers + info.scriptLinks ? 'warn' : 'neutral',
          },
          {
            label: s.external,
            value: String(info.external),
            tone: info.external ? 'warn' : 'neutral',
          },
          { label: s.embeddedImages, value: String(info.embeddedImages) },
        ],
      },
      ...notes,
      { kind: 'note', tone: 'info', text: s.safety },
    ],
  };
}
