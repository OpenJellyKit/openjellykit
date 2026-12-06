import type { XmlElement } from '@/engines/xml-markup';
import { code } from '@/lib/strings';
import { attribute, decodeEntities, elementsOf, plainText, type OdfPart } from './odf-xml';
import { s } from './strings';

/*
 * Turns the body of an OpenDocument text into simple HTML and plain text.
 *
 * Only structure and the commonest emphasis survive: headings, paragraphs,
 * lists, tables, links, footnotes, bold, italic, underline, strike-through,
 * superscript and subscript. Fonts, colours, sizes, page layout and images are
 * not reproduced; images are marked where they stood. The HTML is built from
 * escaped text and a fixed set of tags, and is sanitised again before display.
 */

type TextLook = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  position?: 'super' | 'sub' | 'none';
};

type StyleEntry = { parent: string | null; look: TextLook };

export type ConvertStats = {
  paragraphs: number;
  headings: number;
  lists: number;
  tables: number;
  images: number;
  notes: number;
  links: number;
  comments: number;
  /** True when repeated table rows or cells were cut short. */
  truncated: boolean;
};

export type Converted = { html: string; text: string; stats: ConvertStats };

/** Repeats of a table row or cell honoured at most, and table cells in all. */
const MAX_REPEAT = 1000;
const MAX_CELLS = 200_000;

const SKIPPED = new Set([
  'text:tracked-changes',
  'text:sequence-decls',
  'text:variable-decls',
  'text:user-field-decls',
  'text:dde-connection-decls',
  'office:forms',
  'text:soft-page-break',
  'text:bookmark',
  'text:bookmark-start',
  'text:bookmark-end',
  'text:reference-mark',
  'text:reference-mark-start',
  'text:reference-mark-end',
  'text:change',
  'text:change-start',
  'text:change-end',
  'office:annotation-end',
  'table:table-columns',
  'table:table-column',
  'table:table-header-columns',
  'table:table-column-group',
  'text:table-of-content-source',
  'text:alphabetical-index-source',
  'text:illustration-index-source',
  'text:table-index-source',
  'text:object-index-source',
  'text:user-index-source',
  'text:bibliography-source',
  'text:index-title-template',
]);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readLook(part: OdfPart, properties: XmlElement): TextLook {
  const look: TextLook = {};
  const weight = attribute(part, properties, 'fo:font-weight');
  if (weight !== null) look.bold = weight === 'bold' || Number(weight) >= 600;
  const italic = attribute(part, properties, 'fo:font-style');
  if (italic !== null) look.italic = italic === 'italic' || italic === 'oblique';
  const underline = attribute(part, properties, 'style:text-underline-style');
  if (underline !== null) look.underline = underline !== 'none';
  const strike = attribute(part, properties, 'style:text-line-through-style');
  if (strike !== null) look.strike = strike !== 'none';
  const position = attribute(part, properties, 'style:text-position');
  if (position !== null) {
    const first = position.trim().split(/\s+/)[0] ?? '';
    const percent = Number.parseFloat(first);
    look.position =
      first === 'super' || percent > 0 ? 'super' : first === 'sub' || percent < 0 ? 'sub' : 'none';
  }
  return look;
}

/** Named styles and list styles from the given style containers, later ones winning. */
export class StyleSheet {
  private readonly styles = new Map<string, StyleEntry>();
  private readonly lists = new Map<string, Map<number, boolean>>();
  private readonly resolved = new Map<string, TextLook>();

  add(part: OdfPart, container: XmlElement | null) {
    if (!container) return;
    for (const element of elementsOf(container)) {
      const name = attribute(part, element, 'style:name');
      if (!name) continue;
      const kind = part.name(element.name);
      if (kind === 'style:style') {
        const family = attribute(part, element, 'style:family') ?? '';
        const properties = elementsOf(element).find(
          (child) => part.name(child.name) === 'style:text-properties',
        );
        this.styles.set(code`${family}/${name}`, {
          parent: attribute(part, element, 'style:parent-style-name'),
          look: properties ? readLook(part, properties) : {},
        });
      } else if (kind === 'text:list-style') {
        const levels = new Map<number, boolean>();
        for (const level of elementsOf(element)) {
          const depth = Number(attribute(part, level, 'text:level') ?? '1');
          levels.set(depth, part.name(level.name) === 'text:list-level-style-number');
        }
        this.lists.set(name, levels);
      }
    }
  }

  look(family: string, name: string | null): TextLook {
    if (!name) return {};
    const key = code`${family}/${name}`;
    const cached = this.resolved.get(key);
    if (cached) return cached;
    // Walk up the parents (at most 32, which also stops a loop), then apply from the top down.
    const chain: TextLook[] = [];
    let current: string | null = name;
    for (let step = 0; current && step < 32; step += 1) {
      const entry = this.styles.get(code`${family}/${current}`);
      if (!entry) break;
      chain.push(entry.look);
      current = entry.parent;
    }
    const look = chain.reverse().reduce<TextLook>((sum, next) => ({ ...sum, ...next }), {});
    this.resolved.set(key, look);
    return look;
  }

  ordered(listStyle: string | null, level: number): boolean {
    if (!listStyle) return false;
    const levels = this.lists.get(listStyle);
    return levels?.get(level) ?? levels?.get(1) ?? false;
  }
}

/** One block's worth of inline output. */
type Inline = { html: string[]; text: string[] };

export function convertBody(part: OdfPart, body: XmlElement, styles: StyleSheet): Converted {
  const stats: ConvertStats = {
    paragraphs: 0,
    headings: 0,
    lists: 0,
    tables: 0,
    images: 0,
    notes: 0,
    links: 0,
    comments: 0,
    truncated: false,
  };
  const notes: { mark: string; html: string; lines: string[] }[] = [];
  let cells = 0;
  /** The next number of each list, by xml:id and by style and level, for lists that continue. */
  const listNext = new Map<string, number>();
  const styleNext = new Map<string, number>();
  /** Text boxes and shapes met inside a paragraph, written out after it. */
  let deferred: XmlElement[] = [];

  function blocks(
    container: XmlElement,
    html: string[],
    lines: string[],
    listStyle: string | null,
    listLevel: number,
  ) {
    for (const element of elementsOf(container)) block(element, html, lines, listStyle, listLevel);
  }

  function block(
    element: XmlElement,
    html: string[],
    lines: string[],
    listStyle: string | null,
    listLevel: number,
  ) {
    const name = part.name(element.name);
    if (SKIPPED.has(name)) return;
    switch (name) {
      case 'text:p':
      case 'text:h': {
        const heading = name === 'text:h';
        const base = heading
          ? {}
          : styles.look('paragraph', attribute(part, element, 'text:style-name'));
        const out: Inline = { html: [], text: [] };
        const outer = deferred;
        deferred = [];
        inline(element, base, out);
        const inner = out.html.join('');
        if (heading) {
          stats.headings += 1;
          const level = Math.min(
            6,
            Math.max(1, Number(attribute(part, element, 'text:outline-level') ?? '1') || 1),
          );
          html.push(code`<h${level}>${inner || '<br>'}</h${level}>`);
        } else {
          stats.paragraphs += 1;
          html.push(code`<p>${inner || '<br>'}</p>`);
        }
        lines.push(out.text.join(''));
        const boxes = deferred;
        deferred = outer;
        for (const box of boxes) blocks(box, html, lines, listStyle, listLevel);
        return;
      }
      case 'text:list': {
        stats.lists += 1;
        const style = attribute(part, element, 'text:style-name') ?? listStyle;
        const level = listLevel + 1;
        const ordered = styles.ordered(style, level);
        const items = elementsOf(element).filter((child) => {
          const kind = part.name(child.name);
          return kind === 'text:list-item' || kind === 'text:list-header';
        });
        const first = items[0];
        const explicit = first ? Number(attribute(part, first, 'text:start-value') ?? '') : NaN;
        // A list split by other paragraphs continues the numbering of an earlier one, named
        // by its xml:id, or of the preceding list in the same style and level.
        const levelKey = code`${style ?? ''}/${String(level)}`;
        const continueId = attribute(part, element, 'text:continue-list');
        const continued = continueId
          ? listNext.get(continueId)
          : attribute(part, element, 'text:continue-numbering') === 'true'
            ? styleNext.get(levelKey)
            : undefined;
        const start = explicit || continued || 1;
        const tag = ordered ? 'ol' : 'ul';
        html.push(ordered && start !== 1 ? code`<ol start="${String(start)}">` : code`<${tag}>`);
        let number = start;
        const indent = '  '.repeat(listLevel);
        for (const item of items) {
          const itemHtml: string[] = [];
          const itemLines: string[] = [];
          /** Lines written by a nested list, which already carry their indent and marker. */
          const nested = new Set<number>();
          for (const child of elementsOf(item)) {
            const before = itemLines.length;
            block(child, itemHtml, itemLines, style, level);
            if (part.name(child.name) === 'text:list') {
              for (let index = before; index < itemLines.length; index += 1) nested.add(index);
            }
          }
          html.push(code`<li>${itemHtml.join('')}</li>`);
          const header = part.name(item.name) === 'text:list-header';
          const marker = header ? '' : ordered ? code`${String(number)}. ` : code`• `;
          if (!header) number += 1;
          let marked = false;
          itemLines.forEach((line, index) => {
            if (nested.has(index)) return lines.push(line);
            lines.push((marked ? indent + '  ' : indent + marker) + line);
            marked = true;
          });
        }
        html.push(code`</${tag}>`);
        const id = attribute(part, element, 'xml:id');
        if (id) listNext.set(id, number);
        styleNext.set(levelKey, number);
        return;
      }
      case 'table:table':
        stats.tables += 1;
        table(element, html, lines);
        return;
      case 'draw:frame':
      case 'draw:a':
      case 'draw:text-box':
      case 'draw:g':
      case 'draw:custom-shape':
      case 'draw:rect':
      case 'draw:ellipse': {
        const out: Inline = { html: [], text: [] };
        inline(element, {}, out);
        if (out.html.length > 0) {
          html.push(code`<p>${out.html.join('')}</p>`);
          lines.push(out.text.join(''));
        }
        const boxes = deferred;
        deferred = [];
        for (const box of boxes) blocks(box, html, lines, listStyle, listLevel);
        return;
      }
      default:
        // Sections, indexes and other containers: their content is ordinary blocks.
        blocks(element, html, lines, listStyle, listLevel);
    }
  }

  function table(element: XmlElement, html: string[], lines: string[]) {
    const rows: { row: XmlElement; header: boolean }[] = [];
    const collect = (container: XmlElement, header: boolean) => {
      for (const child of elementsOf(container)) {
        const kind = part.name(child.name);
        if (kind === 'table:table-row') rows.push({ row: child, header });
        else if (kind === 'table:table-header-rows') collect(child, true);
        else if (kind === 'table:table-rows' || kind === 'table:table-row-group')
          collect(child, header);
      }
    };
    collect(element, false);
    html.push('<table><tbody>');
    for (const { row, header } of rows) {
      const cellTag = header ? 'th' : 'td';
      const repeat = repeats(row, 'table:number-rows-repeated');
      const rowHtml: string[] = [];
      const rowText: string[] = [];
      for (const cell of elementsOf(row)) {
        if (part.name(cell.name) !== 'table:table-cell') continue;
        const cellHtml: string[] = [];
        const cellLines: string[] = [];
        blocks(cell, cellHtml, cellLines, null, 0);
        const span = (key: string, attr: string) => {
          const value = Number(attribute(part, cell, key) ?? '1');
          return value > 1 ? code` ${attr}="${String(Math.min(value, MAX_REPEAT))}"` : '';
        };
        const open = code`<${cellTag}${span('table:number-columns-spanned', 'colspan')}${span('table:number-rows-spanned', 'rowspan')}>`;
        for (let index = repeats(cell, 'table:number-columns-repeated'); index > 0; index -= 1) {
          if (!countCell()) break;
          rowHtml.push(code`${open}${cellHtml.join('')}</${cellTag}>`);
          rowText.push(cellLines.join(' '));
        }
      }
      for (let index = repeat; index > 0; index -= 1) {
        // The first copy's cells were counted as they were built; each repeat adds as many again.
        if (index < repeat) cells += rowHtml.length;
        if (cells > MAX_CELLS) {
          stats.truncated = true;
          break;
        }
        html.push(code`<tr>${rowHtml.join('')}</tr>`);
        lines.push(rowText.join('\t'));
      }
    }
    html.push('</tbody></table>');
  }

  function repeats(element: XmlElement, key: string): number {
    const value = Number(attribute(part, element, key) ?? '1');
    if (!Number.isFinite(value) || value < 1) return 1;
    if (value > MAX_REPEAT) stats.truncated = true;
    return Math.min(Math.floor(value), MAX_REPEAT);
  }

  function countCell(): boolean {
    cells += 1;
    if (cells > MAX_CELLS) stats.truncated = true;
    return cells <= MAX_CELLS;
  }

  function inline(element: XmlElement, look: TextLook, out: Inline) {
    for (const node of element.children) {
      if (node.kind === 'text') {
        const text = decodeEntities(node.raw).replace(/[ \t\r\n]+/g, ' ');
        if (text) push(out, look, escapeHtml(text), text);
        continue;
      }
      if (node.kind === 'cdata') {
        const text = node.raw.slice(9, -3);
        push(out, look, escapeHtml(text), text);
        continue;
      }
      if (node.kind !== 'element') continue;
      const name = part.name(node.name);
      if (SKIPPED.has(name)) continue;
      switch (name) {
        case 'text:s': {
          const count = Math.min(
            1000,
            Math.max(1, Number(attribute(part, node, 'text:c') ?? '1') || 1),
          );
          push(out, look, ' '.repeat(count), ' '.repeat(count));
          break;
        }
        case 'text:tab':
          push(out, look, ' ', '\t');
          break;
        case 'text:line-break':
          out.html.push('<br>');
          out.text.push('\n');
          break;
        case 'text:span':
          inline(
            node,
            { ...look, ...styles.look('text', attribute(part, node, 'text:style-name')) },
            out,
          );
          break;
        case 'text:a': {
          const href = attribute(part, node, 'xlink:href') ?? '';
          const inner: Inline = { html: [], text: [] };
          inline(node, look, inner);
          if (/^(https?:|mailto:)/i.test(href.trim())) {
            stats.links += 1;
            out.html.push(code`<a href="${escapeHtml(href.trim())}">${inner.html.join('')}</a>`);
          } else {
            out.html.push(...inner.html);
          }
          out.text.push(...inner.text);
          break;
        }
        case 'text:note': {
          stats.notes += 1;
          const citation = elementsOf(node).find(
            (child) => part.name(child.name) === 'text:note-citation',
          );
          const bodyElement = elementsOf(node).find(
            (child) => part.name(child.name) === 'text:note-body',
          );
          const mark = (citation ? plainText(citation).trim() : '') || String(notes.length + 1);
          const noteHtml: string[] = [];
          const noteLines: string[] = [];
          if (bodyElement) blocks(bodyElement, noteHtml, noteLines, null, 0);
          notes.push({ mark, html: noteHtml.join(''), lines: noteLines });
          out.html.push(code`<sup>[${escapeHtml(mark)}]</sup>`);
          out.text.push(code`[${mark}]`);
          break;
        }
        case 'office:annotation':
          stats.comments += 1;
          break;
        case 'draw:frame': {
          const image = elementsOf(node).find((child) => part.name(child.name) === 'draw:image');
          const box = elementsOf(node).find((child) => part.name(child.name) === 'draw:text-box');
          if (box) deferred.push(box);
          else if (image) {
            stats.images += 1;
            const title = elementsOf(node).find(
              (child) =>
                part.name(child.name) === 'svg:title' || part.name(child.name) === 'svg:desc',
            );
            const label = title ? plainText(title).trim() : '';
            const marker = label ? s.imageNamed(label) : s.image;
            out.html.push(code`<em>${escapeHtml(marker)}</em>`);
            out.text.push(marker);
          }
          break;
        }
        case 'text:p':
        case 'text:h':
        case 'text:list':
        case 'table:table':
        case 'draw:g':
        case 'draw:custom-shape':
        case 'draw:rect':
        case 'draw:ellipse':
          deferred.push(node);
          break;
        default:
          // Fields (dates, page numbers, titles…) store the text they display.
          inline(node, look, out);
      }
    }
  }

  function push(out: Inline, look: TextLook, html: string, text: string) {
    let wrapped = html;
    if (look.bold) wrapped = code`<strong>${wrapped}</strong>`;
    if (look.italic) wrapped = code`<em>${wrapped}</em>`;
    if (look.underline) wrapped = code`<u>${wrapped}</u>`;
    if (look.strike) wrapped = code`<s>${wrapped}</s>`;
    if (look.position === 'super') wrapped = code`<sup>${wrapped}</sup>`;
    if (look.position === 'sub') wrapped = code`<sub>${wrapped}</sub>`;
    out.html.push(wrapped);
    out.text.push(text);
  }

  const html: string[] = [];
  const lines: string[] = [];
  blocks(body, html, lines, null, 0);
  if (notes.length > 0) {
    html.push(code`<hr>`);
    lines.push('');
    for (const note of notes) {
      const mark = code`<sup>[${escapeHtml(note.mark)}]</sup> `;
      html.push(
        note.html.startsWith('<p>') ? code`<p>${mark}${note.html.slice(3)}` : mark + note.html,
      );
      lines.push(code`[${note.mark}] ${note.lines.join(' ')}`);
    }
  }
  return { html: html.join('\n'), text: lines.join('\n').replace(/\s+$/, '') + '\n', stats };
}
