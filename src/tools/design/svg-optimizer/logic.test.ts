import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { optimizeInWorker, optimizeSvg, resultFromOutcome, savingsNotice } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const defaults: Options = defaultValues(fields);

function opts(changes: Partial<Options> = {}): Options {
  return { ...defaults, ...changes };
}

async function errorOf(input: string): Promise<ToolError> {
  try {
    await optimizeSvg(input, defaults);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('optimizeSvg', () => {
  it('removes editor metadata and comments and shortens paths (known output)', async () => {
    const input =
      `<?xml version="1.0"?><!-- made in an editor --><svg ${NS} xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="100" height="50" viewBox="0 0 100 50">` +
      '<metadata>x</metadata><g inkscape:label="L"><path d="M 10.123456 20.987654 L 30.5555 40.4444 Z" fill="#ff0000"/></g></svg>';
    const result = await optimizeSvg(input, defaults);
    expect(result.output).toBe(
      `<svg ${NS} width="100" height="50" viewBox="0 0 100 50"><path fill="red" d="m10.123 20.988 20.432 19.456Z"/></svg>`,
    );
    expect(result.before).toBe(input.length);
    expect(result.after).toBe(result.output.length);
    expect(result.noNamespace).toBe(false);
  });

  it('keeps the viewBox, and the sample shrinks by more than half', async () => {
    const result = await optimizeSvg(s.sample, defaults);
    expect(result.output).toContain('viewBox="0 0 96 96"');
    expect(result.output).not.toMatch(/inkscape|sodipodi|metadata|Illustrator/);
    expect(result.after).toBeLessThan(result.before / 2);
  });

  it('rounds to the chosen number of decimal places', async () => {
    const input = `<svg ${NS}><path d="M 10.123456 20.987654 L 30.5555 40.4444"/></svg>`;
    expect((await optimizeSvg(input, opts({ precision: 1 }))).output).toBe(
      `<svg ${NS}><path d="m10.1 21 20.5 19.4"/></svg>`,
    );
    const whole = (await optimizeSvg(input, opts({ precision: 0 }))).output;
    expect(/d="([^"]*)"/.exec(whole)?.[1]).toMatch(/^[mlMl\d -]+$/);
    expect((await optimizeSvg(input, opts({ precision: 5 }))).output).toContain('10.12346');
  });

  it('removes unused ids unless asked to keep them', async () => {
    const input = `<svg ${NS}><rect id="unused-long-name" width="1" height="1"/></svg>`;
    expect((await optimizeSvg(input, defaults)).output).not.toContain('id=');
    expect((await optimizeSvg(input, opts({ keepIds: true }))).output).toContain(
      'id="unused-long-name"',
    );
  });

  it('leaves scripts alone by default and strips them on request', async () => {
    const input = `<svg ${NS} onload="go()"><script>go()</script><rect onclick="x()" width="1" height="1"/></svg>`;
    const kept = (await optimizeSvg(input, defaults)).output;
    expect(kept).toContain('<script>');
    expect(kept).toContain('onclick');
    const stripped = (await optimizeSvg(input, opts({ removeScripts: true }))).output;
    expect(stripped).not.toMatch(/script|onload|onclick/);
  });

  it('indents on request', async () => {
    const input = `<svg ${NS}><g><rect width="1" height="1"/><circle r="1"/></g></svg>`;
    const pretty = (await optimizeSvg(input, opts({ pretty: true }))).output;
    expect(pretty.split('\n').length).toBeGreaterThan(2);
    expect(pretty).toContain('\n  <');
    expect((await optimizeSvg(input, defaults)).output).not.toContain('\n');
  });

  it('runs once or repeatedly', async () => {
    const input = `<svg ${NS}><g><g><g fill="red"><rect width="1" height="1"/></g></g></g></svg>`;
    const once = await optimizeSvg(input, opts({ multipass: false }));
    const many = await optimizeSvg(input, opts({ multipass: true }));
    expect(many.after).toBeLessThanOrEqual(once.after);
    expect(many.output).toContain('fill="red"');
  });

  it('keeps Unicode text and counts sizes in UTF-8 bytes', async () => {
    const input = `<svg ${NS}><text>Café 日本 😀</text></svg>`;
    const result = await optimizeSvg(input, defaults);
    expect(result.output).toContain('Café 日本 😀');
    expect(result.before).toBe(Buffer.byteLength(input, 'utf8'));
  });

  it('flags a root without the SVG namespace', async () => {
    expect(
      (await optimizeSvg('<svg><rect width="1" height="1"/></svg>', defaults)).noNamespace,
    ).toBe(true);
  });

  it('handles a large file', async () => {
    const body = '<rect x="1.123456" y="2" width="3" height="4" fill="#ff0000"/>'.repeat(20_000);
    const result = await optimizeSvg(`<svg ${NS}>${body}</svg>`, defaults);
    expect(result.after).toBeLessThan(result.before);
  });
});

describe('optimizeSvg errors', () => {
  it('refuses empty input, text and other XML documents', async () => {
    expect((await errorOf('')).message).toContain('There is no SVG here yet');
    expect((await errorOf('just words')).message).toContain('text before the first tag');
    expect((await errorOf('<html><body/></html>')).message).toBe(s.notSvg('html'));
  });

  it('reports where malformed XML breaks', async () => {
    const error = await errorOf(`<svg ${NS}>\n<g>\n</svg>`);
    expect(error.message).toBe(s.invalidXml);
    expect(error.detail).toMatch(/^Line 3, column \d+: /);
  });

  it('keeps the detail across the worker boundary', async () => {
    const outcome = await optimizeInWorker('<svg><g></svg>', defaults);
    expect(outcome.ok).toBe(false);
    expect(() => resultFromOutcome(outcome)).toThrow(s.invalidXml);
    try {
      resultFromOutcome(outcome);
    } catch (error) {
      expect((error as ToolError).detail).toMatch(/^Line 1, column/);
    }
    const good = await optimizeInWorker(`<svg ${NS}/>`, defaults);
    expect(resultFromOutcome(good).output).toBe(`<svg ${NS}/>`);
  });
});

describe('savingsNotice', () => {
  it('describes smaller, unchanged and larger results', () => {
    expect(savingsNotice({ before: 4096, after: 1024 })).toEqual({
      tone: 'ok',
      text: s.smaller('4 KB', '1 KB', '−75%'),
    });
    expect(savingsNotice({ before: 100, after: 100 }).tone).toBe('info');
    expect(savingsNotice({ before: 100, after: 120 })).toEqual({
      tone: 'warn',
      text: s.larger('100 B', '120 B', '+20%'),
    });
  });
});
