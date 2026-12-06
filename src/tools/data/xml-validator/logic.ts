import { describeXmlProblem, parseXml, type XmlProblem } from '@/engines/xml-markup';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

const CONTEXT_LINES = 2;
const MAX_EXCERPT_CHARS = 160;

/** The lines around a problem, numbered, with a caret under its column. */
export function excerpt(text: string, problem: XmlProblem): string {
  const lines = text.split('\n');
  const first = Math.max(1, problem.line - CONTEXT_LINES);
  const last = Math.min(lines.length, problem.line);
  const width = String(last).length;
  const out: string[] = [];
  for (let number = first; number <= last; number++) {
    const chars = Array.from((lines[number - 1] ?? '').replace(/\r$/, ''));
    let shown = chars;
    let caretColumn = problem.column;
    if (number === problem.line && chars.length > MAX_EXCERPT_CHARS) {
      // Keep the error in view on very long lines, such as minified XML.
      const start = Math.max(0, problem.column - 1 - MAX_EXCERPT_CHARS / 2);
      shown = chars.slice(start, start + MAX_EXCERPT_CHARS);
      caretColumn = problem.column - start;
    } else if (chars.length > MAX_EXCERPT_CHARS) {
      shown = chars.slice(0, MAX_EXCERPT_CHARS);
    }
    const gutter = String(number).padStart(width, ' ');
    out.push(code`${gutter} | ${shown.join('').replace(/\t/g, ' ')}`);
    if (number === problem.line) {
      out.push(code`${' '.repeat(width)} | ${' '.repeat(Math.max(0, caretColumn - 1))}^`);
    }
  }
  return out.join('\n');
}

export function inspect(text: string): Readout {
  const result = parseXml(text);
  if (!result.ok) {
    const { problem } = result;
    return {
      summary: { tone: 'danger', text: s.notWellFormed(problem.line, problem.column) },
      sections: [
        {
          kind: 'rows',
          rows: [
            { label: s.problem, value: describeXmlProblem(problem), tone: 'danger' },
            { label: s.line, value: formatNumber(problem.line, 0), mono: true },
            { label: s.column, value: formatNumber(problem.column, 0), mono: true },
          ],
        },
        ...(problem.code === 'empty'
          ? []
          : [{ kind: 'code' as const, title: s.where, text: excerpt(text, problem) }]),
      ],
    };
  }

  const { stats } = result;
  return {
    summary: { tone: 'ok', text: s.wellFormed(stats.root) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.elements, value: formatNumber(stats.elements, 0) },
          { label: s.attributes, value: formatNumber(stats.attributes, 0) },
          { label: s.depth, value: s.levels(stats.maxDepth) },
          { label: s.names, value: formatNumber(stats.distinctNames, 0) },
        ],
      },
      {
        kind: 'rows',
        title: s.document,
        rows: [
          { label: s.root, value: stats.root, mono: true },
          { label: s.version, value: stats.version ?? s.notDeclared, mono: stats.version !== null },
          {
            label: s.encoding,
            value: stats.encoding ?? s.notDeclared,
            mono: stats.encoding !== null,
          },
          { label: s.doctype, value: stats.doctype ? s.present : s.absent },
          { label: s.namespaces, value: formatNumber(stats.namespaces, 0), mono: true },
          { label: s.comments, value: formatNumber(stats.comments, 0), mono: true },
          { label: s.cdata, value: formatNumber(stats.cdata, 0), mono: true },
          {
            label: s.instructions,
            value: formatNumber(stats.processingInstructions, 0),
            mono: true,
          },
        ],
      },
      ...(stats.entitiesUnchecked
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.entitiesUnchecked }]
        : []),
      { kind: 'note', tone: 'info', text: s.scope },
    ],
  };
}
