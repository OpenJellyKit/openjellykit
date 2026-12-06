import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_OUTPUT_CHARS,
  codeScript,
  countCells,
  joinText,
  notebookSummary,
  parseNotebook,
  pickRepresentation,
  stripAnsi,
} from './logic';
import meta from './meta';
import { s } from './strings';

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as ToolError).message;
  }
  throw new Error('expected a ToolError');
}

const v4 = (cells: unknown[], metadata: unknown = {}) =>
  JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata, cells });

describe('parseNotebook', () => {
  it('reads the sample notebook: language, kernel, cells and outputs', () => {
    const notebook = parseNotebook(s.sampleText);
    expect(notebook.format).toBe('4.5');
    expect(notebook.language).toBe('python');
    expect(notebook.kernel).toBe('Python 3');
    expect(notebook.extension).toBe('.py');
    expect(countCells(notebook)).toEqual({ code: 4, markdown: 2, raw: 0, outputs: 4 });
    const [first, second, third, fourth, , last] = notebook.cells;
    expect(first?.kind === 'markdown' && first.source.startsWith('# Coffee stand sales\n\n')).toBe(
      true,
    );
    expect(second).toMatchObject({
      kind: 'code',
      count: 1,
      outputs: [{ kind: 'stream', name: 'stdout', text: expect.stringContaining('Tue: 45 cups') }],
    });
    expect(third).toMatchObject({ outputs: [{ kind: 'text', text: "('Tue', 45)" }] });
    expect(fourth?.kind === 'code' && fourth.outputs[0]?.kind).toBe('image');
    expect(last).toMatchObject({
      outputs: [{ kind: 'error', name: 'KeyError', value: "'Thu'" }],
    });
    // Colour codes are gone from the traceback.
    expect(
      last?.kind === 'code' && last.outputs[0]?.kind === 'error' && last.outputs[0].traceback,
    ).not.toContain('\u001b');
  });

  it('reads nbformat 3 worksheets, headings and short output keys', () => {
    const notebook = parseNotebook(
      JSON.stringify({
        nbformat: 3,
        nbformat_minor: 0,
        metadata: { language: 'python' },
        worksheets: [
          {
            cells: [
              { cell_type: 'heading', level: 2, source: ['Results'] },
              {
                cell_type: 'code',
                input: ['1 + 1'],
                prompt_number: 3,
                outputs: [
                  { output_type: 'pyout', text: ['2'] },
                  { output_type: 'stream', stream: 'stderr', text: 'warning\n' },
                  { output_type: 'pyerr', ename: 'ValueError', evalue: 'bad', traceback: [] },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(notebook.format).toBe('3.0');
    expect(notebook.cells[0]).toEqual({ kind: 'markdown', source: '## Results' });
    expect(notebook.cells[1]).toEqual({
      kind: 'code',
      source: '1 + 1',
      count: 3,
      outputs: [
        { kind: 'text', text: '2', truncated: false },
        { kind: 'stream', name: 'stderr', text: 'warning\n', truncated: false },
        { kind: 'error', name: 'ValueError', value: 'bad', traceback: '' },
      ],
    });
  });

  it('points attachment links at the attached image', () => {
    const notebook = parseNotebook(
      v4([
        {
          cell_type: 'markdown',
          source: '![logo](attachment:logo.png)',
          attachments: { 'logo.png': { 'image/png': 'iVBORw0KGgo=' } },
        },
      ]),
    );
    expect(notebook.cells[0]).toEqual({
      kind: 'markdown',
      source: '![logo](data:image/png;base64,iVBORw0KGgo=)',
    });
  });

  it('keeps Unicode intact and handles an empty notebook', () => {
    const notebook = parseNotebook(
      v4([{ cell_type: 'markdown', source: ['Ünïcödé ', '日本語 🚀'] }]),
    );
    expect(notebook.cells[0]).toEqual({ kind: 'markdown', source: 'Ünïcödé 日本語 🚀' });
    const empty = parseNotebook(v4([]));
    expect(empty.cells).toEqual([]);
    expect(empty.language).toBeNull();
    expect(empty.extension).toBe('.txt');
    expect(empty.format).toBe('4.5');
  });

  it('skips cells and outputs of unknown kinds and hostile keys', () => {
    const notebook = parseNotebook(
      v4([
        { cell_type: 'mystery', source: 'x' },
        null,
        'text',
        {
          cell_type: 'code',
          source: 'x',
          execution_count: null,
          outputs: [
            { output_type: 'update_display_data' },
            { output_type: 'display_data', data: { ['__proto__']: 'x' } },
          ],
        },
      ]),
    );
    expect(notebook.cells).toEqual([
      { kind: 'code', source: 'x', count: null, outputs: [{ kind: 'unshown', mime: '__proto__' }] },
    ]);
  });

  it('refuses empty files, invalid JSON and JSON that is not a notebook', () => {
    expect(message(() => parseNotebook(''))).toBe(s.empty);
    expect(message(() => parseNotebook('  \n'))).toBe(s.empty);
    expect(message(() => parseNotebook('{"cells": ['))).toBe(s.notJson);
    expect(message(() => parseNotebook('[1, 2]'))).toBe(s.notNotebook);
    expect(message(() => parseNotebook('{"nbformat": 4}'))).toBe(s.notNotebook);
  });

  it('copes with very large outputs and many cells', () => {
    const big = 'x'.repeat(MAX_OUTPUT_CHARS + 10);
    const cells = Array.from({ length: 5000 }, (_, index) => ({
      cell_type: 'code',
      source: `print(${index})`,
      execution_count: index + 1,
      outputs: index === 0 ? [{ output_type: 'stream', name: 'stdout', text: big }] : [],
    }));
    const notebook = parseNotebook(v4(cells));
    expect(notebook.cells).toHaveLength(5000);
    const first = notebook.cells[0];
    expect(first?.kind === 'code' && first.outputs[0]).toMatchObject({
      truncated: true,
      text: big.slice(0, MAX_OUTPUT_CHARS),
    });
  });
});

describe('pickRepresentation', () => {
  it('prefers an image, then HTML, Markdown and text, and never JavaScript', () => {
    expect(pickRepresentation({ 'text/plain': 'a', 'image/png': 'AAAA' })).toEqual({
      kind: 'image',
      mime: 'image/png',
      dataUrl: 'data:image/png;base64,AAAA',
    });
    expect(pickRepresentation({ 'text/plain': 'a', 'text/html': ['<b>', 'x</b>'] })).toEqual({
      kind: 'html',
      html: '<b>x</b>',
    });
    expect(pickRepresentation({ 'text/plain': 'a', 'text/markdown': '**x**' })).toEqual({
      kind: 'markdown',
      source: '**x**',
    });
    expect(
      pickRepresentation({ 'application/javascript': 'alert(1)', 'text/plain': 'fallback' }),
    ).toEqual({ kind: 'text', text: 'fallback', truncated: false });
    expect(pickRepresentation({ 'application/vnd.jupyter.widget-view+json': {} })).toEqual({
      kind: 'unshown',
      mime: 'application/vnd.jupyter.widget-view+json',
    });
    expect(pickRepresentation({ 'application/json': { a: [1] } })).toEqual({
      kind: 'text',
      text: '{\n  "a": [\n    1\n  ]\n}',
      truncated: false,
    });
    expect(pickRepresentation({})).toBeNull();
  });

  it('wraps SVG as a data URL and rejects image data that is not Base64', () => {
    const svg = pickRepresentation({
      'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    expect(svg).toEqual({
      kind: 'image',
      mime: 'image/svg+xml',
      dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`,
    });
    expect(pickRepresentation({ 'image/png': 'not base64!"><script>', 'text/plain': 'p' })).toEqual(
      {
        kind: 'text',
        text: 'p',
        truncated: false,
      },
    );
    expect(pickRepresentation({ 'image/png': 'AAAA\nBBBB\n' })).toMatchObject({
      dataUrl: 'data:image/png;base64,AAAABBBB',
    });
  });
});

describe('helpers', () => {
  it('joins line lists and strips terminal colour codes', () => {
    expect(joinText(['a\n', 'b'])).toBe('a\nb');
    expect(joinText(undefined)).toBe('');
    expect(
      stripAnsi('\u001b[0;31mKeyError\u001b[0m: x \u001b]8;;http://e\u0007link\u001b]8;;\u0007'),
    ).toBe('KeyError: x link');
  });

  it('exports the code cells as a percent-format script', () => {
    const notebook = parseNotebook(s.sampleText);
    const script = codeScript(notebook);
    expect(script.startsWith('# %%\nsales = {"Mon": 34')).toBe(true);
    expect(script.match(/# %%/g)).toHaveLength(4);
    const js = parseNotebook(
      v4([{ cell_type: 'code', source: 'let a = 1;  \n' }], {
        language_info: { name: 'javascript' },
      }),
    );
    expect(js.extension).toBe('.js');
    expect(codeScript(js)).toBe('// %%\nlet a = 1;\n');
    const sql = parseNotebook(
      v4([{ cell_type: 'code', source: 'SELECT 1;' }], {
        language_info: { name: 'sql', file_extension: '.sql' },
      }),
    );
    expect(codeScript(sql)).toBe('-- %%\nSELECT 1;\n');
  });

  it('names no other product or service in its copy or keywords', () => {
    expect(JSON.stringify(meta)).not.toMatch(/colab|matplotlib/i);
  });

  it('summarises the notebook', () => {
    const readout = notebookSummary(parseNotebook(s.sampleText));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '6',
      'python',
      '4',
      'nbformat 4.5',
    ]);
  });
});
