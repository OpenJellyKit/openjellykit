import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { ReadoutSection } from '@/lib/readout';
import {
  analyzeInWorker,
  analyzeSvg,
  reportFromOutcome,
  reportReadout,
  type FindingKind,
} from './logic';
import { s } from './strings';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

function kinds(findings: { kind: FindingKind }[]): FindingKind[] {
  return findings.map((f) => f.kind);
}

async function errorOf(text: string): Promise<ToolError> {
  try {
    await analyzeSvg(text);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

function table(sections: ReadoutSection[], title: string) {
  const section = sections.find((x) => x.kind === 'table' && x.title === title);
  if (section?.kind !== 'table') throw new Error(`no table ${title}`);
  return section;
}

describe('analyzeSvg: structure', () => {
  it('counts elements per tag, depth, ids, comments and text', async () => {
    const report = await analyzeSvg(
      `<!-- a --><svg ${NS} width="24" height="24" viewBox="0 0 24 24"><!-- b -->` +
        '<g id="a"><rect id="r"/><rect/><g><circle/></g></g><text>Hi</text></svg>',
    );
    expect(report.elementCount).toBe(7);
    expect(report.maxDepth).toBe(4);
    expect(report.tags).toEqual([
      ['g', 2],
      ['rect', 2],
      ['circle', 1],
      ['svg', 1],
      ['text', 1],
    ]);
    expect(report.ids).toBe(2);
    expect(report.comments).toBe(2);
    expect(report.textElements).toBe(1);
    expect(report.findings).toEqual([]);
    expect(report.size).toEqual({ width: 24, height: 24, source: 'attributes' });
    expect(report.root).toMatchObject({ name: 'svg', viewBox: '0 0 24 24' });
  });

  it('reports size in CSS pixels from mm, and from the viewBox alone', async () => {
    const mm = await analyzeSvg(`<svg ${NS} width="25.4mm" height="12.7mm"/>`);
    expect(mm.size.width).toBeCloseTo(96, 10);
    expect(mm.size.height).toBeCloseTo(48, 10);
    const box = await analyzeSvg(`<svg ${NS} viewBox="0 0 640 480"/>`);
    expect(box.size).toEqual({ width: 640, height: 480, source: 'viewBox' });
  });

  it('counts editor metadata and embedded raster images', async () => {
    const report = await analyzeSvg(
      `<svg ${NS} xmlns:inkscape="i" xmlns:sodipodi="s"><sodipodi:namedview/><metadata/>` +
        '<inkscape:perspective/><image href="data:image/png;base64,iVBORw0KGgo="/></svg>',
    );
    expect(report.editorElements).toBe(3);
    expect(report.embeddedImages).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it('measures the size in UTF-8 bytes and keeps Unicode text intact', async () => {
    const text = `<svg ${NS}><text>日本語 😀</text><title>Café</title></svg>`;
    const report = await analyzeSvg(text);
    expect(report.bytes).toBe(Buffer.byteLength(text, 'utf8'));
    expect(report.tags.map(([tag]) => tag)).toEqual(['svg', 'text', 'title']);
  });

  it('is not confused by tags and attributes named after object properties', async () => {
    const report = await analyzeSvg(
      `<svg ${NS}><__proto__ constructor="1" __proto__="x"/><constructor/><toString/></svg>`,
    );
    expect(report.elementCount).toBe(4);
    expect(report.tags.find(([t]) => t === '__proto__')?.[1]).toBe(1);
    expect(report.tags.find(([t]) => t === 'constructor')?.[1]).toBe(1);
  });

  it('handles a large document', async () => {
    const body = '<rect x="1" y="2" width="3" height="4"/>'.repeat(100_000);
    const report = await analyzeSvg(`<svg ${NS}>${body}</svg>`);
    expect(report.elementCount).toBe(100_001);
    expect(report.tags[0]).toEqual(['rect', 100_000]);
  });
});

describe('analyzeSvg: findings', () => {
  it('flags scripts, handlers and script URLs as high severity', async () => {
    const report = await analyzeSvg(
      `<svg ${NS} onload="steal()"><script>alert(1)</script>` +
        '<a href="javascript:alert(1)"><rect/></a>' +
        '<a xlink:href=" jav&#x09;ascript:alert(2)"/>' +
        '<a href="&#106;avascript:alert(3)"/>' +
        '<svg:script xmlns:svg="x"/></svg>',
    );
    expect(kinds(report.findings)).toEqual([
      'handler',
      'script',
      'scriptUrl',
      'scriptUrl',
      'scriptUrl',
      'script',
    ]);
    expect(report.findings.every((f) => f.severity === 'danger')).toBe(true);
    expect(report.findings[0]).toMatchObject({ where: '<svg> onload', value: 'steal()' });
    expect(report.findings[1]).toMatchObject({ where: '<script>', value: 'alert(1)' });
  });

  it('finds a script URL anywhere in an animation values list', async () => {
    const report = await analyzeSvg(
      `<svg ${NS}><a><animate attributeName="href" values="#a; javascript:alert(1)"/>` +
        '<text>x</text></a></svg>',
    );
    expect(kinds(report.findings)).toEqual(['scriptUrl', 'animatedLink']);
    expect(report.findings[0]).toMatchObject({ severity: 'danger', where: '<animate> values' });
  });

  it('finds handlers in any case, and frames and HTML data URLs', async () => {
    const report = await analyzeSvg(
      `<svg ${NS}><rect ONCLICK="x()"/><foreignObject><iframe src="https://evil.test"/></foreignObject>` +
        '<a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;"/></svg>',
    );
    expect(kinds(report.findings).sort()).toEqual(
      ['embed', 'external', 'foreignObject', 'handler', 'htmlUrl'].sort(),
    );
  });

  it('flags external references but not fragments or data URLs', async () => {
    const report = await analyzeSvg(
      `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink">` +
        '<use href="#icon"/><use xlink:href="sprite.svg#icon"/>' +
        '<image href="https://cdn.test/a.png"/><image href="data:image/png;base64,AAAA"/>' +
        '<rect fill="url(#grad)" style="fill: url(\'//cdn.test/p.svg#p\')"/>' +
        '<path filter="url(https://x.test/f.svg#f)"/>' +
        '<a href="https://example.com">x</a></svg>',
    );
    expect(report.findings.map((f) => [f.kind, f.value])).toEqual([
      ['external', 'sprite.svg#icon'],
      ['external', 'https://cdn.test/a.png'],
      ['styleUrl', '//cdn.test/p.svg#p'],
      ['styleUrl', 'https://x.test/f.svg#f'],
      ['link', 'https://example.com'],
    ]);
    expect(report.findings.at(-1)?.severity).toBe('info');
  });

  it('reads CSS in style elements, including CDATA', async () => {
    const report = await analyzeSvg(
      `<svg ${NS}><style><![CDATA[@import url("https://fonts.test/a.css"); ` +
        '.a { background: url(https://img.test/b.png) } .b { fill: url(#ok) }]]></style>' +
        "<style>@import 'local.css';</style></svg>",
    );
    expect(report.findings.map((f) => [f.kind, f.value])).toEqual([
      ['styleImport', 'https://fonts.test/a.css'],
      ['styleUrl', 'https://img.test/b.png'],
      ['styleImport', 'local.css'],
    ]);
  });

  it('flags external stylesheet instructions, entities, DTDs and link-changing animation', async () => {
    const report = await analyzeSvg(
      '<?xml-stylesheet type="text/css" href="https://x.test/s.css"?>' +
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" ' +
        '[<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]>' +
        `<svg ${NS}><a><set attributeName="href" to="https://x.test"/><text>&lol2;</text></a></svg>`,
    );
    expect(kinds(report.findings)).toEqual([
      'entity',
      'stylesheetPi',
      'animatedLink',
      'externalDtd',
    ]);
  });

  it('shortens long values, by characters', async () => {
    const report = await analyzeSvg(`<svg ${NS} onload="${'😀'.repeat(200)}"/>`);
    const value = report.findings[0]?.value ?? '';
    expect([...value]).toHaveLength(80);
    expect(value.endsWith('…')).toBe(true);
  });
});

describe('analyzeSvg: errors', () => {
  it('refuses empty input and non-SVG documents', async () => {
    expect((await errorOf('')).message).toContain('There is no SVG here yet');
    expect((await errorOf('hello')).message).toContain('text before the first tag');
    expect((await errorOf('<html><body/></html>')).message).toBe(s.notSvgRoot('html'));
  });

  it('gives the line and column of malformed XML', async () => {
    const error = await errorOf(`<svg ${NS}>\n  <g>\n</svg>`);
    expect(error.message).toBe(s.invalidXml);
    expect(error.detail).toMatch(/^Line 3, column \d+: /);
  });

  it('explains nesting too deep to parse instead of crashing', async () => {
    const deep = `<svg ${NS}>${'<g>'.repeat(50_000)}${'</g>'.repeat(50_000)}</svg>`;
    expect((await errorOf(deep)).message).toBe(s.tooComplex);
  });

  it('carries the detail across the worker boundary', async () => {
    const outcome = await analyzeInWorker('<svg><g></svg>');
    expect(outcome.ok).toBe(false);
    let caught: unknown;
    try {
      reportFromOutcome(outcome);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ToolError);
    expect((caught as ToolError).detail).toMatch(/^Line 1, column/);
    const good = await analyzeInWorker(`<svg ${NS}/>`);
    expect(reportFromOutcome(good).elementCount).toBe(1);
  });
});

describe('reportReadout', () => {
  it('summarises a clean file as ok', async () => {
    const readout = reportReadout(await analyzeSvg(`<svg ${NS} viewBox="0 0 10 5"/>`));
    expect(readout.summary).toEqual({ tone: 'ok', text: s.safeSummary });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: s.renderedSize,
      value: '10 × 5 px',
      hint: s.fromViewBox,
    });
    expect(table(readout.sections, s.elementsTitle).rows).toEqual([['svg', '1']]);
  });

  it('picks the tone of the worst finding and lists findings first', async () => {
    const danger = reportReadout(
      await analyzeSvg(`<svg ${NS}><script/><a href="https://e.x"/></svg>`),
    );
    expect(danger.summary).toEqual({ tone: 'danger', text: s.dangerSummary(2) });
    expect(table(danger.sections, s.findingsTitle).rows[0]).toEqual([
      s.severityDanger,
      s.kindScript,
      '<script>',
      'script',
    ]);
    const warn = reportReadout(await analyzeSvg(`<svg ${NS}><image href="a.png"/></svg>`));
    expect(warn.summary?.tone).toBe('warn');
    const info = reportReadout(await analyzeSvg(`<svg ${NS}><a href="https://e.x"/></svg>`));
    expect(info.summary).toEqual({ tone: 'info', text: s.infoSummary(1) });
  });

  it('warns about a missing namespace and an unusable viewBox', async () => {
    const readout = reportReadout(await analyzeSvg('<svg viewBox="0 0 0 10"/>'));
    const root = readout.sections.find((x) => x.kind === 'rows' && x.title === s.rootTitle);
    if (root?.kind !== 'rows') throw new Error('no root rows');
    expect(root.rows.find((r) => r.label === s.viewBox)).toMatchObject({ tone: 'warn' });
    expect(root.rows.find((r) => r.label === s.namespace)).toMatchObject({
      tone: 'warn',
      value: s.notSet,
    });
  });

  it('caps long tables with a note', async () => {
    const tags = Array.from({ length: 70 }, (_, i) => `<t${i}/>`).join('');
    const handlers = '<rect onclick="x"/>'.repeat(120);
    const readout = reportReadout(await analyzeSvg(`<svg ${NS}>${tags}${handlers}</svg>`));
    expect(table(readout.sections, s.elementsTitle).rows).toHaveLength(60);
    expect(table(readout.sections, s.findingsTitle).rows).toHaveLength(100);
    const notes = readout.sections
      .filter((x) => x.kind === 'note')
      .map((x) => x.kind === 'note' && x.text);
    expect(notes).toContain(s.moreTags(12));
    expect(notes).toContain(s.moreFindings(20));
  });
});
