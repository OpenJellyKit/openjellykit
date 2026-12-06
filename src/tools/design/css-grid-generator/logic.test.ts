import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_TRACKS,
  areaText,
  fitAreaText,
  buildCss,
  buildHtml,
  fitCells,
  paintCells,
  parseAreaText,
  parseTracks,
  readGrid,
} from './logic';
import { s } from './strings';

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

const sample = {
  columns: '220px 1fr 1fr',
  rows: 'auto 1fr auto',
  areas: s.sampleAreas,
};

describe('parseTracks', () => {
  it('counts plain tracks, minmax, fit-content and repeat', () => {
    expect(parseTracks('1fr 2fr')).toEqual({ css: '1fr 2fr', count: 2 });
    expect(parseTracks('  200px   auto  min-content 30% 0 ').count).toBe(5);
    expect(parseTracks('minmax(100px, 1fr) fit-content(20rem)').count).toBe(2);
    expect(parseTracks('repeat(3, 1fr)').count).toBe(3);
    expect(parseTracks('100px repeat(2, 1fr minmax(0, 2fr))').count).toBe(5);
    expect(parseTracks('1.5FR .5fr').count).toBe(2);
  });

  it('refuses what it cannot draw, with the reason', () => {
    expect(message(() => parseTracks(''))).toBe(s.noTracks);
    expect(message(() => parseTracks('   '))).toBe(s.noTracks);
    expect(message(() => parseTracks('1fr banana'))).toBe(s.badTrack('banana'));
    expect(message(() => parseTracks('repeat(auto-fill, minmax(100px, 1fr))'))).toBe(s.autoRepeat);
    expect(message(() => parseTracks('repeat(0, 1fr)'))).toBe(s.badRepeatCount);
    expect(message(() => parseTracks('repeat(13, 1fr)'))).toBe(s.badRepeatCount);
    expect(message(() => parseTracks('[full-start] 1fr'))).toBe(s.lineNames);
    expect(message(() => parseTracks('minmax(1fr, 100px)'))).toBe(s.badTrack('minmax(1fr, 100px)'));
    expect(message(() => parseTracks('1fr)'))).toBe(s.badTrack('1fr)'));
    expect(message(() => parseTracks('repeat(2, 1fr'))).toBe(s.badTrack('repeat(2, 1fr'));
    expect(message(() => parseTracks('1fr '.repeat(MAX_TRACKS + 1)))).toBe(
      s.tooManyTracks(MAX_TRACKS),
    );
    expect(message(() => parseTracks('repeat(12, 1fr 1fr)'))).toBe(s.tooManyTracks(MAX_TRACKS));
    expect(message(() => parseTracks('１fr'))).toBe(s.badTrack('１fr'));
  });

  it('stays fast on long hostile input', () => {
    const started = performance.now();
    expect(() => parseTracks(`${'9'.repeat(50_000)}x`)).toThrow(ToolError);
    expect(() => parseTracks('('.repeat(50_000))).toThrow(ToolError);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('parseAreaText', () => {
  it('reads names, dots and quoted CSS lines', () => {
    expect(parseAreaText('"a a ."\n"b ... c";')).toEqual([
      ['a', 'a', null],
      ['b', null, 'c'],
    ]);
    expect(parseAreaText('\n  \n')).toEqual([]);
    expect(parseAreaText('café 見出し _x')).toEqual([['café', '見出し', '_x']]);
  });

  it('rejects names CSS would not take', () => {
    expect(message(() => parseAreaText('1st'))).toBe(s.badAreaName('1st'));
    expect(message(() => parseAreaText('a<b>'))).toBe(s.badAreaName('a<b>'));
    expect(message(() => parseAreaText('🎉'))).toBe(s.badAreaName('🎉'));
  });

  it('rejects names that grid-area would read as a keyword, not as the area', () => {
    // `grid-area: auto` places the item automatically, and `span` or a CSS-wide
    // keyword is not a name there, so the area rule would silently not apply.
    for (const name of ['auto', 'Span', 'inherit', 'initial', 'unset', 'revert', 'default']) {
      expect(message(() => parseAreaText(`${name} main`))).toBe(s.reservedAreaName(name));
      expect(
        message(() =>
          paintCells([[null, null]], { row: 0, column: 0 }, { row: 0, column: 0 }, name),
        ),
      ).toBe(s.reservedAreaName(name));
    }
    expect(parseAreaText('autos spanner')).toEqual([['autos', 'spanner']]);
  });
});

describe('readGrid', () => {
  it('reads the sample layout', () => {
    const grid = readGrid(sample);
    expect(grid.columnCount).toBe(3);
    expect(grid.rowCount).toBe(3);
    expect(grid.areas).toEqual([
      { name: 'header', rowStart: 1, rowEnd: 2, columnStart: 1, columnEnd: 4 },
      { name: 'sidebar', rowStart: 2, rowEnd: 3, columnStart: 1, columnEnd: 2 },
      { name: 'main', rowStart: 2, rowEnd: 3, columnStart: 2, columnEnd: 4 },
      { name: 'footer', rowStart: 3, rowEnd: 4, columnStart: 1, columnEnd: 4 },
    ]);
  });

  it('gives an empty grid when no areas are written', () => {
    const grid = readGrid({ ...sample, areas: '' });
    expect(grid.areas).toEqual([]);
    expect(grid.cells).toEqual([
      [null, null, null],
      [null, null, null],
      [null, null, null],
    ]);
  });

  it('reports areas that do not fit the tracks, and areas that are not rectangles', () => {
    expect(message(() => readGrid({ ...sample, rows: '1fr 1fr' }))).toBe(s.areaRowCount(3, 2));
    expect(message(() => readGrid({ ...sample, areas: 'a a a\nb b\nc c c' }))).toBe(
      s.areaColumnCount(2, 2, 3),
    );
    expect(message(() => readGrid({ ...sample, areas: 'a a b\nb a a\nc c c' }))).toBe(
      s.notRectangle('a'),
    );
    expect(message(() => readGrid({ ...sample, areas: 'a . a\nb b b\nc c c' }))).toBe(
      s.notRectangle('a'),
    );
  });
});

describe('painting', () => {
  const cells = readGrid(sample).cells;

  it('fills a rectangle in either drag direction', () => {
    const { cells: out, removed } = paintCells(
      cells,
      { row: 2, column: 2 },
      { row: 1, column: 1 },
      'content',
    );
    expect(removed).toEqual([]);
    expect(out).toEqual([
      ['header', 'header', 'header'],
      ['sidebar', 'content', 'content'],
      ['footer', 'content', 'content'],
    ]);
  });

  it('removes an area that the paint cuts in two, and says so', () => {
    const { cells: out, removed } = paintCells(
      cells,
      { row: 0, column: 1 },
      { row: 0, column: 1 },
      'logo',
    );
    expect(removed).toEqual(['header']);
    expect(out[0]).toEqual([null, 'logo', null]);
  });

  it('keeps an area that is trimmed to a smaller rectangle', () => {
    const { cells: out, removed } = paintCells(
      cells,
      { row: 0, column: 2 },
      { row: 0, column: 2 },
      null,
    );
    expect(removed).toEqual([]);
    expect(out[0]).toEqual(['header', 'header', null]);
  });

  it('moves a name that is painted somewhere else', () => {
    const { cells: out } = paintCells(
      cells,
      { row: 2, column: 0 },
      { row: 2, column: 0 },
      'header',
    );
    expect(out[0]).toEqual([null, null, null]);
    expect(out[2]).toEqual(['header', 'footer', 'footer']);
  });

  it('refuses a brush name CSS would not take', () => {
    expect(
      message(() => paintCells(cells, { row: 0, column: 0 }, { row: 0, column: 0 }, '9lives')),
    ).toBe(s.badAreaName('9lives'));
  });

  it('fits cells to new track counts without leaving broken areas', () => {
    expect(fitCells(cells, 2, 2)).toEqual([
      ['header', 'header'],
      ['sidebar', 'main'],
    ]);
    expect(fitCells([['a']], 2, 2)).toEqual([
      ['a', null],
      [null, null],
    ]);
  });

  it('writes aligned area text that reads back the same', () => {
    const text = areaText(cells);
    expect(text).toBe('header  header header\nsidebar main   main\nfooter  footer footer');
    expect(parseAreaText(text)).toEqual(cells);
  });
});

describe('output', () => {
  it('builds the CSS a browser needs', () => {
    const grid = readGrid(sample);
    expect(buildCss(grid, { columnGap: 16, rowGap: 16, selector: 'layout' })).toBe(
      [
        '.layout {',
        '  display: grid;',
        '  grid-template-columns: 220px 1fr 1fr;',
        '  grid-template-rows: auto 1fr auto;',
        '  grid-template-areas:',
        '    "header  header header"',
        '    "sidebar main   main"',
        '    "footer  footer footer";',
        '  gap: 16px;',
        '}',
        '',
        '.header { grid-area: header; }',
        '.sidebar { grid-area: sidebar; }',
        '.main { grid-area: main; }',
        '.footer { grid-area: footer; }',
      ].join('\n'),
    );
  });

  it('writes row then column gap when they differ and omits areas when none are named', () => {
    const grid = readGrid({ columns: 'repeat(2, 1fr)', rows: '100px', areas: '' });
    const css = buildCss(grid, { columnGap: 8, rowGap: 24, selector: ' cards ' });
    expect(css).toContain('gap: 24px 8px;');
    expect(css).not.toContain('grid-template-areas');
    expect(buildHtml(grid, 'cards')).toBe(
      '<div class="cards">\n  <div>1</div>\n  <div>2</div>\n</div>',
    );
  });

  it('builds HTML with one element per area', () => {
    expect(buildHtml(readGrid(sample), 'layout')).toBe(
      [
        '<div class="layout">',
        '  <div class="header">header</div>',
        '  <div class="sidebar">sidebar</div>',
        '  <div class="main">main</div>',
        '  <div class="footer">footer</div>',
        '</div>',
      ].join('\n'),
    );
  });

  it('refuses a class name that would break the markup', () => {
    const grid = readGrid(sample);
    expect(message(() => buildHtml(grid, '"><script>'))).toBe(s.badSelector);
    expect(message(() => buildCss(grid, { columnGap: 0, rowGap: 0, selector: '' }))).toBe(
      s.badSelector,
    );
  });
});

describe('fitAreaText', () => {
  it('pads or trims area lines to the track counts', () => {
    expect(fitAreaText({ ...sample, columns: '1fr 1fr' })).toBe(
      'header  header\nsidebar main\nfooter  footer',
    );
    expect(fitAreaText({ columns: '1fr 1fr', rows: '1fr 1fr', areas: 'a' })).toBe('a .\n. .');
  });

  it('has nothing to fit when the areas match, are empty or the tracks are wrong', () => {
    expect(fitAreaText(sample)).toBeNull();
    expect(fitAreaText({ ...sample, areas: '' })).toBeNull();
    expect(fitAreaText({ ...sample, columns: 'nope' })).toBeNull();
  });
});
