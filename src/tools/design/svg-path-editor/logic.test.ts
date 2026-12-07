import { describe, expect, it } from 'vitest';
import {
  analyzePath,
  appendSampleCommand,
  buildSvgMarkup,
  computeCanvasViewBox,
  extractPathData,
  flipPath,
  formatPath,
  moveCommandPoint,
  normalizePathToOrigin,
  parseSvgPath,
  PRESETS,
  scalePath,
  toAbsolute,
  toggleCommandCase,
  toRelative,
  translatePath,
} from './logic';

describe('design/svg-path-editor logic', () => {
  it('parses all W3C path commands including implicit repeats, sign-separated numbers and compact arc flags', () => {
    const parsed = parseSvgPath(
      'M10-20 30 40h15v-10C50 30 60 10 70 20S90 40 100 20Q110 0 120 20T140 20A25 25 0 01165 45.5z',
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.commands.map((c) => c.type)).toEqual([
      'M',
      'L',
      'h',
      'v',
      'C',
      'S',
      'Q',
      'T',
      'A',
      'z',
    ]);
    expect(parsed.commands[0]?.values).toEqual([10, -20]);
    expect(parsed.commands[1]?.values).toEqual([30, 40]);
    // Packed arc flags: 01 followed by 165 and 45.5
    expect(parsed.commands[8]?.values).toEqual([25, 25, 0, 0, 1, 165, 45.5]);
  });

  it('parses decimal-separated tokens like .5.5 cleanly', () => {
    const parsed = parseSvgPath('M.5.5l.25-.75');
    expect(parsed.errors).toEqual([]);
    expect(parsed.commands).toEqual([
      { type: 'M', values: [0.5, 0.5] },
      { type: 'l', values: [0.25, -0.75] },
    ]);
  });

  it('extracts path data from full <svg> markup and d="..." attributes', () => {
    const fromSvg = extractPathData(
      '<svg viewBox="0 0 24 24"><path fill="none" d="M 2 12 L 22 12" /></svg>',
    );
    expect(fromSvg).toEqual({
      pathData: 'M 2 12 L 22 12',
      extractedFromSvg: true,
      foundPath: true,
    });

    const fromAttr = extractPathData('d="M 0 0 L 10 10"');
    expect(fromAttr).toEqual({
      pathData: 'M 0 0 L 10 10',
      extractedFromSvg: false,
      foundPath: true,
    });

    const missing = extractPathData('<svg><circle cx="10" cy="10" r="5" /></svg>');
    expect(missing.extractedFromSvg).toBe(true);
    expect(missing.foundPath).toBe(false);
  });

  it('reports syntax issues without throwing and keeps valid commands', () => {
    const parsed = parseSvgPath('M 10 20 L 30');
    expect(parsed.commands).toEqual([{ type: 'M', values: [10, 20] }]);
    expect(parsed.errors.length).toBeGreaterThan(0);

    const badArc = parseSvgPath('M 0 0 A 10 10 0 2 1 20 20');
    expect(badArc.errors.length).toBeGreaterThan(0);
  });

  it('converts losslessly between absolute and relative commands', () => {
    const original = parseSvgPath(PRESETS[3]!.d).commands;
    const origAnalysis = analyzePath(original);

    const rel = toRelative(original);
    expect(rel[0]?.type).toBe('M');
    expect(rel.slice(1).every((c) => c.type === c.type.toLowerCase())).toBe(true);

    const relAnalysis = analyzePath(rel);
    expect(relAnalysis.bounds.minX).toBeCloseTo(origAnalysis.bounds.minX, 4);
    expect(relAnalysis.bounds.maxX).toBeCloseTo(origAnalysis.bounds.maxX, 4);
    expect(relAnalysis.bounds.minY).toBeCloseTo(origAnalysis.bounds.minY, 4);
    expect(relAnalysis.bounds.maxY).toBeCloseTo(origAnalysis.bounds.maxY, 4);
    expect(relAnalysis.length).toBeCloseTo(origAnalysis.length, 3);

    const backToAbs = toAbsolute(rel);
    expect(backToAbs.every((c) => c.type === c.type.toUpperCase())).toBe(true);
    expect(formatPath(backToAbs, { precision: 2, minify: false })).toBe(
      formatPath(original, { precision: 2, minify: false }),
    );
  });

  it('toggles a single command case while preserving geometry', () => {
    const cmds = parseSvgPath('M 10 20 L 40 50 L 80 50').commands;
    const toggled = toggleCommandCase(cmds, 1);
    expect(toggled[1]).toEqual({ type: 'l', values: [30, 30] });
    expect(toggled[2]).toEqual({ type: 'L', values: [80, 50] });
  });

  it('translates, scales, normalizes and mirrors paths including arc sweep flags', () => {
    const badge = parseSvgPath(PRESETS[3]!.d).commands;
    const origBounds = analyzePath(badge).bounds;

    const translated = translatePath(badge, 15, -5);
    const tBounds = analyzePath(translated).bounds;
    expect(tBounds.minX).toBeCloseTo(origBounds.minX + 15, 3);
    expect(tBounds.minY).toBeCloseTo(origBounds.minY - 5, 3);

    const doubled = scalePath(badge, 2);
    const dBounds = analyzePath(doubled).bounds;
    expect(dBounds.width).toBeCloseTo(origBounds.width * 2, 2);
    expect(dBounds.height).toBeCloseTo(origBounds.height * 2, 2);

    const normalized = normalizePathToOrigin(badge);
    const nBounds = analyzePath(normalized).bounds;
    expect(nBounds.minX).toBeCloseTo(0, 3);
    expect(nBounds.minY).toBeCloseTo(0, 3);

    const flipped = flipPath(badge, 'x');
    const fBounds = analyzePath(flipped).bounds;
    expect(fBounds.width).toBeCloseTo(origBounds.width, 2);
    expect(fBounds.height).toBeCloseTo(origBounds.height, 2);
    // Arc sweep flag flipped from 1 to 0
    const origArc = badge.find((c) => c.type === 'A');
    const flippedArc = flipped.find((c) => c.type === 'A');
    expect(flippedArc?.values[4]).toBe(origArc?.values[4] ? 0 : 1);
  });

  it('updates anchor and Bézier handle coordinates in both absolute and relative modes', () => {
    const absCmds = parseSvgPath('M 0 0 C 10 20 30 40 50 60').commands;
    const movedEnd = moveCommandPoint(absCmds, 1, 'end', 80, 90, 2);
    expect(movedEnd[1]?.values).toEqual([10, 20, 30, 40, 80, 90]);

    const movedCp1 = moveCommandPoint(absCmds, 1, 'cp1', 15, 25, 2);
    expect(movedCp1[1]?.values).toEqual([15, 25, 30, 40, 50, 60]);

    const relCmds = toRelative(absCmds);
    const movedRel = moveCommandPoint(relCmds, 1, 'cp2', 35, 45, 2);
    expect(movedRel[1]?.type).toBe('c');
    expect(movedRel[1]?.values.slice(2, 4)).toEqual([35, 45]);
  });

  it('formats minified paths compactly and round-trips through parseSvgPath', () => {
    for (const preset of PRESETS) {
      const cmds = parseSvgPath(preset.d).commands;
      const readable = formatPath(cmds, { precision: 2, minify: false });
      const minified = formatPath(cmds, { precision: 2, minify: true });
      expect(minified.length).toBeLessThan(readable.length);

      const reparsed = parseSvgPath(minified);
      expect(reparsed.errors).toEqual([]);
      const a1 = analyzePath(cmds);
      const a2 = analyzePath(reparsed.commands);
      expect(a2.bounds.width).toBeCloseTo(a1.bounds.width, 2);
      expect(a2.bounds.height).toBeCloseTo(a1.bounds.height, 2);
    }
  });

  it('appends sample commands and generates valid standalone SVG markup', () => {
    let cmds = parseSvgPath('M 10 10').commands;
    cmds = appendSampleCommand(cmds, 'L');
    cmds = appendSampleCommand(cmds, 'Q');
    cmds = appendSampleCommand(cmds, 'C');
    cmds = appendSampleCommand(cmds, 'Z');
    expect(cmds.map((c) => c.type)).toEqual(['M', 'L', 'Q', 'C', 'Z']);

    const analysis = analyzePath(cmds);
    const vb = computeCanvasViewBox(analysis.bounds);
    expect(vb.width).toBeGreaterThan(0);
    expect(vb.gridStep).toBeGreaterThan(0);

    const svg = buildSvgMarkup(
      formatPath(cmds, { precision: 1, minify: false }),
      analysis.bounds,
      'tint',
    );
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('<path d="M 10 10');
  });
});
