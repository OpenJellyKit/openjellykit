// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertPasted, plainTextToHtml } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { headingStyle: 'atx', bullet: '-', images: 'keep', gfm: true };
const html = (source: string, options: Partial<Options> = {}) =>
  convertPasted({ kind: 'html', html: source }, { ...base, ...options });

describe('convertPasted', () => {
  it('converts the sample as pasted from Google Docs', async () => {
    const result = await html(s.sampleHtml);
    expect(result.markdown).toBe(
      [
        '# Quarterly garden club update',
        '',
        'The spring seed swap raised **more than we expected**, and the new compost bays are *finished*.',
        '',
        '## What happens next',
        '',
        '1. Order the raised-bed timber',
        '2. Book the hall for the autumn show',
        '   - Confirm the judges',
        '   - ~~Divide the seed packets~~',
        '',
        '| **Item** | **Owner** | **Due** |',
        '| --- | --- | --- |',
        '| Timber order | Priya | 12 May |',
        '| Hall booking | Tom | 30 May |',
        '',
        'Minutes from the last meeting are on the [club website](https://example.org/garden-club).',
      ].join('\n'),
    );
    expect(result.notes).toEqual([]);
  });

  it('applies the heading, bullet and table options', async () => {
    const source = '<h1>Title</h1><ul><li>a</li></ul><table><tr><td>x</td></tr></table>';
    const result = await html(source, { headingStyle: 'setext', bullet: '+', gfm: false });
    expect(result.markdown).toMatch(/^Title\n=====\n\n\+ a\n\n<table>/);
  });

  it('keeps or leaves out pictures, and explains pictures stuck on the copying computer', async () => {
    const source =
      '<p>Logo <img src="https://example.org/logo.png" alt="Logo"></p><p><img src="file:///C:/Users/a/clip_image001.png"></p>';
    const kept = await html(source);
    expect(kept.markdown).toBe('Logo ![Logo](https://example.org/logo.png)');
    expect(kept.notes).toEqual([s.localImages(1)]);
    const dropped = await html(source, { images: 'drop' });
    expect(dropped.markdown).toBe('Logo');
    expect(dropped.notes).toEqual([]);
  });

  it('says when content that is not text was removed', async () => {
    const result = await html(
      '<p>Hi</p><iframe src="https://x.example"></iframe><script>x()</script>',
    );
    expect(result.markdown).toBe('Hi');
    expect(result.notes).toEqual([s.removed]);
  });

  it('converts plain text as escaped paragraphs and says there was no formatting', async () => {
    const result = await convertPasted(
      { kind: 'text', text: 'First *line*\nsame paragraph\n\n\n# Not a heading — ünïcode 🌱' },
      base,
    );
    expect(result.markdown).toBe(
      'First \\*line\\*  \nsame paragraph\n\n\\# Not a heading — ünïcode 🌱',
    );
    expect(result.notes).toEqual([s.plainOnly]);
  });

  it('returns nothing, and no notes, for empty input', async () => {
    expect(await convertPasted({ kind: 'text', text: '  \n ' }, base)).toEqual({
      markdown: '',
      notes: [],
    });
    expect(await html('')).toEqual({ markdown: '', notes: [] });
  });

  it('handles a long pasted document', async () => {
    const rows = Array.from(
      { length: 3000 },
      (_, i) => `<p><span style="font-weight:700">${i}</span> row</p>`,
    );
    const result = await html(rows.join(''));
    expect(result.markdown.split('\n\n')).toHaveLength(3000);
    expect(result.markdown.endsWith('**2999** row')).toBe(true);
  });
});

describe('plainTextToHtml', () => {
  it('splits paragraphs on blank lines, keeps single breaks and escapes markup', () => {
    expect(plainTextToHtml('a <b>\r\nc\n \n\nd & e')).toBe(
      '<p>a &lt;b&gt;<br>c</p><p>d &amp; e</p>',
    );
    expect(plainTextToHtml('')).toBe('');
  });
});
