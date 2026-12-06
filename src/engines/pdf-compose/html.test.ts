// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/engines/markdown';
import { htmlToBlocks, tidyInlines, type Block } from './index';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC';

const map = (html: string, options = {}) => htmlToBlocks(html, options);

describe('htmlToBlocks', () => {
  it('maps headings, paragraphs and inline styles', async () => {
    const { blocks } = await map(
      '<h2>Title <em>here</em></h2><p>Some <strong>bold</strong>, <i>italic</i>, <s>gone</s>, <code>x()</code> and <a href="https://e.com">a link</a>.</p>',
    );
    expect(blocks).toEqual([
      { type: 'heading', level: 2, inlines: [{ text: 'Title ' }, { text: 'here', italic: true }] },
      {
        type: 'paragraph',
        inlines: [
          { text: 'Some ' },
          { text: 'bold', bold: true },
          { text: ', ' },
          { text: 'italic', italic: true },
          { text: ', ' },
          { text: 'gone', strike: true },
          { text: ', ' },
          { text: 'x()', code: true },
          { text: ' and ' },
          { text: 'a link', link: 'https://e.com' },
          { text: '.' },
        ],
      },
    ]);
  });

  it('collapses whitespace as a browser does and keeps <br> as a line break', async () => {
    const { blocks } = await map('<p>\n  one   two\n<br>\n three  </p>');
    expect(blocks).toEqual([
      { type: 'paragraph', inlines: [{ text: 'one two' }, { text: '\n' }, { text: 'three' }] },
    ]);
    expect(tidyInlines([{ text: '  ' }, { text: '\n' }])).toEqual([]);
  });

  it('reads a newline between inline elements as a space, not a <br>', async () => {
    const expected = [
      {
        type: 'paragraph',
        inlines: [{ text: 'bold', bold: true }, { text: ' ' }, { text: 'italic', italic: true }],
      },
    ];
    expect((await map('<p><b>bold</b>\n<i>italic</i></p>')).blocks).toEqual(expected);
    // Markdown's soft line break between two emphasised words.
    const html = await renderMarkdown('**bold**\n*italic*', { gfm: true, breaks: false });
    expect((await map(html)).blocks).toEqual(expected);
  });

  it('drops scripts, styles, event handlers and unsafe links', async () => {
    const { blocks } = await map(
      '<style>p{color:red}</style><script>alert(1)</script><p onclick="x()">Hi <a href="javascript:alert(1)">there</a></p>',
    );
    expect(blocks).toEqual([{ type: 'paragraph', inlines: [{ text: 'Hi ' }, { text: 'there' }] }]);
  });

  it('maps nested lists, ordered starts and blockquotes', async () => {
    const { blocks } = await map(
      '<ol start="3"><li>three<ul><li>inner</li></ul></li><li><p>four</p></li></ol><blockquote><p>quoted</p></blockquote><hr><pre><code>  a\n  b\n</code></pre>',
    );
    expect(blocks).toEqual<Block[]>([
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [
          {
            blocks: [
              { type: 'paragraph', inlines: [{ text: 'three' }] },
              {
                type: 'list',
                ordered: false,
                items: [{ blocks: [{ type: 'paragraph', inlines: [{ text: 'inner' }] }] }],
              },
            ],
          },
          { blocks: [{ type: 'paragraph', inlines: [{ text: 'four' }] }] },
        ],
      },
      { type: 'quote', blocks: [{ type: 'paragraph', inlines: [{ text: 'quoted' }] }] },
      { type: 'rule' },
      { type: 'code', text: '  a\n  b\n' },
    ]);
  });

  it('maps tables with a header row, alignment and spanning cells', async () => {
    const { blocks } = await map(
      '<table><thead><tr><th>A</th><th align="right">B</th></tr></thead><tbody><tr><td colspan="2">wide</td></tr><tr><td><p>one</p><p>two</p></td><td>3</td></tr></tbody></table>',
    );
    expect(blocks).toEqual([
      {
        type: 'table',
        header: [[{ text: 'A' }], [{ text: 'B' }]],
        rows: [
          [[{ text: 'wide' }], []],
          [[{ text: 'one' }, { text: '\n' }, { text: 'two' }], [{ text: '3' }]],
        ],
        align: ['left', 'right'],
      },
    ]);
  });

  it('moves images out of table cells to just after the table, rather than dropping them', async () => {
    const { blocks } = await map(
      `<table><tr><td><img src="${PNG}" alt="logo"></td><td>Name<ul><li><img src="${PNG}" alt="nested"></li></ul></td></tr></table><p>after</p>`,
    );
    expect(blocks.map((block) => block.type)).toEqual(['table', 'image', 'image', 'paragraph']);
    expect(blocks[1]).toMatchObject({ type: 'image', alt: 'logo' });
    expect(blocks[2]).toMatchObject({ type: 'image', alt: 'nested' });
    expect(blocks[0]).toMatchObject({ type: 'table', rows: [[[], [{ text: 'Name' }]]] });
  });

  it('embeds data: images, counts remote and missing ones, and fetches nothing', async () => {
    const result = await map(
      `<p>before <img src="${PNG}" alt="dot" width="40"> after</p><img src="https://example.com/x.png"><img src="//cdn.example/x.png"><img src="local.png"><img src="other.png">`,
      { resolveImage: (src: string) => (src === 'local.png' ? dataBytes() : undefined) },
    );
    expect(result.remoteImages).toBe(2);
    expect(result.missingImages).toBe(1);
    expect(result.blocks.map((block) => block.type)).toEqual(['paragraph', 'image', 'image']);
    expect(result.blocks[1]).toMatchObject({
      type: 'image',
      format: 'png',
      pixelWidth: 1,
      pixelHeight: 1,
      alt: 'dot',
      width: 30,
    });
  });

  it('counts images whose data cannot be read', async () => {
    const result = await map('<img src="data:image/png;base64,AAAA">', {
      makeImage: async () => {
        throw new Error('decode failed');
      },
    });
    expect(result.unreadableImages).toBe(1);
    expect(result.blocks).toEqual([]);
  });

  it('reads the task boxes of Markdown and HTML lists', async () => {
    const html = await renderMarkdown('- [x] done\n- [ ] open\n- plain', {
      gfm: true,
      breaks: false,
    });
    const { blocks } = await map(html);
    const list = blocks[0];
    expect(list?.type === 'list' && list.items.map((item) => item.checked)).toEqual([
      true,
      false,
      undefined,
    ]);
    expect(list?.type === 'list' && list.items[0]?.blocks).toEqual([
      { type: 'paragraph', inlines: [{ text: 'done' }] },
    ]);
  });

  it('reads the task boxes of HTML lists, though the sanitiser removes inputs', async () => {
    const { blocks } = await map(
      '<ul><li><input type="checkbox" checked disabled> done</li><li><p><input type="CHECKBOX"> open</p></li><li>plain <input type="checkbox" checked> inline</li></ul><p><input type="checkbox"> loose</p>',
    );
    const list = blocks[0];
    expect(list?.type === 'list' && list.items.map((item) => item.checked)).toEqual([
      true,
      false,
      undefined,
    ]);
    expect(list?.type === 'list' && list.items.map((item) => item.blocks)).toEqual([
      [{ type: 'paragraph', inlines: [{ text: 'done' }] }],
      [{ type: 'paragraph', inlines: [{ text: 'open' }] }],
      [{ type: 'paragraph', inlines: [{ text: 'plain inline' }] }],
    ]);
    // A box anywhere else is removed with the other form controls, not drawn as a symbol.
    expect(blocks[1]).toEqual({ type: 'paragraph', inlines: [{ text: 'loose' }] });
  });

  it('turns rendered Markdown into the same structure', async () => {
    const html = await renderMarkdown(
      '# Plan\n\nText with **bold** and `code`.\n\n| Item | Cost |\n| :-- | --: |\n| Tea | 3 |\n\n> note\n\n```\nx = 1\n```\n',
      { gfm: true, breaks: false },
    );
    const { blocks } = await map(html);
    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'table',
      'quote',
      'code',
    ]);
    const table = blocks[2];
    expect(table?.type === 'table' && table.align).toEqual(['left', 'right']);
  });

  it('refuses nesting deep enough to exhaust the stack', async () => {
    const html = '<div>'.repeat(600) + 'deep' + '</div>'.repeat(600);
    await expect(map(html)).rejects.toThrow('nested too deeply');
  });

  it('gives nothing for empty or whitespace-only HTML', async () => {
    expect((await map('')).blocks).toEqual([]);
    expect((await map('  <p> </p>\n')).blocks).toEqual([]);
  });

  it('keeps text in any script, for the layout to check', async () => {
    const { blocks } = await map('<p>Привет 你好 🙂</p>');
    expect(blocks).toEqual([{ type: 'paragraph', inlines: [{ text: 'Привет 你好 🙂' }] }]);
  });
});

function dataBytes(): Uint8Array {
  const binary = atob(PNG.split(',')[1] as string);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
