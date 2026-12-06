// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { composePdf } from '@/engines/pdf-compose';
import { defaultValues } from '@/lib/fields';
import { formatFromName, imageResolver, pdfName, setupFor, sourceBlocks } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const loadFont = async (name: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${name}`));

describe('sourceBlocks', () => {
  it('keeps the line breaks of plain text, or joins them into paragraphs', async () => {
    const text = 'Dear Ana,\nthanks for the notes.\n\nBest,\nBruno';
    expect((await sourceBlocks(text, { ...defaults })).blocks).toEqual([
      { type: 'paragraph', inlines: [{ text }] },
    ]);
    expect((await sourceBlocks(text, { ...defaults, lineBreaks: 'join' })).blocks).toEqual([
      { type: 'paragraph', inlines: [{ text: 'Dear Ana, thanks for the notes.' }] },
      { type: 'paragraph', inlines: [{ text: 'Best, Bruno' }] },
    ]);
  });

  it('renders Markdown, names the first heading and reports images it left out', async () => {
    const source = await sourceBlocks(
      '# Trip *notes*\n\n![map](https://example.com/map.png) ![photo](img/photo.png) ![me](me.png)',
      { ...defaults, format: 'markdown' },
      [{ name: 'Photo.PNG', bytes: PNG }],
    );
    expect(source.title).toBe('Trip notes');
    expect(source.blocks.map((block) => block.type)).toEqual(['heading', 'image']);
    expect(source.notes).toEqual([
      '1 image on the web left out: this tool never fetches anything.',
      '1 image named in the document but not added under Images left out.',
    ]);
  });

  it('sanitises HTML and keeps its structure', async () => {
    const source = await sourceBlocks('<script>alert(1)</script><h3>Hi</h3><ul><li>one</li></ul>', {
      ...defaults,
      format: 'html',
    });
    expect(source.blocks).toEqual([
      { type: 'heading', level: 3, inlines: [{ text: 'Hi' }] },
      {
        type: 'list',
        ordered: false,
        items: [{ blocks: [{ type: 'paragraph', inlines: [{ text: 'one' }] }] }],
      },
    ]);
  });

  it('refuses empty input in every format', async () => {
    await expect(sourceBlocks('  \n ', defaults)).rejects.toThrow(s.nothingToWrite);
    await expect(sourceBlocks('<p> </p>', { ...defaults, format: 'html' })).rejects.toThrow(
      s.nothingToWrite,
    );
  });

  it('makes a real PDF from each sample', async () => {
    for (const [format, sample] of [
      ['text', s.sampleText],
      ['markdown', s.sampleMarkdown],
      ['html', s.sampleHtml],
    ] as const) {
      const options = { ...defaults, format };
      const source = await sourceBlocks(sample, options);
      const { bytes, pages } = await composePdf(source.blocks, setupFor(options), { loadFont });
      expect(pages).toBe(1);
      expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    }
  });
});

describe('setupFor', () => {
  it('sizes the page and margins in points', () => {
    const setup = setupFor(defaults);
    expect(setup.width).toBeCloseTo(595.28, 1);
    expect(setup.height).toBeCloseTo(841.89, 1);
    expect(setup.margins.left).toBeCloseTo(56.69, 1);
    expect(setup.fontSize).toBe(11);
    // Kept line breaks show blank lines exactly, with no extra space between paragraphs.
    expect(setup.paragraphSpacing).toBe(0);
    expect(setup.footer).toBeUndefined();
  });

  it('turns the page round, numbers pages and sets monospace only for plain text', () => {
    const landscape = setupFor({
      ...defaults,
      paper: 'letter',
      orientation: 'landscape',
      font: 'monospace',
      pageNumbers: 'number-of-total',
    });
    expect([landscape.width, landscape.height]).toEqual([792, 612]);
    expect(landscape.monospace).toBe(true);
    expect(landscape.footer).toBe('Page {page} of {pages}');
    const markdown = setupFor({ ...defaults, format: 'markdown', font: 'monospace' }, 'Title');
    expect(markdown.monospace).toBeUndefined();
    expect(markdown.paragraphSpacing).toBeUndefined();
    expect(markdown.title).toBe('Title');
    expect(setupFor({ ...defaults, pageNumbers: 'number' }).footer).toBe('{page}');
  });
});

describe('names', () => {
  it('reads the format from a file name', () => {
    expect(formatFromName('README.md')).toBe('markdown');
    expect(formatFromName('page.HTM')).toBe('html');
    expect(formatFromName('notes.txt')).toBe('text');
    expect(formatFromName('data.csv')).toBeNull();
  });

  it('names the PDF after the file, or the format', () => {
    expect(pdfName('notes.final.txt', 'text')).toBe('notes.final.pdf');
    expect(pdfName(null, 'markdown')).toBe('markdown.pdf');
    expect(pdfName(null, 'html')).toBe('page.pdf');
    expect(pdfName(null, 'text')).toBe('text.pdf');
  });

  it('finds added images by file name, whatever the path, case or encoding', () => {
    const resolve = imageResolver([{ name: 'Mon été.jpg', bytes: PNG }]);
    expect(resolve('photos/mon%20%C3%A9t%C3%A9.JPG?v=2')).toBe(PNG);
    expect(resolve('C:\\pics\\Mon été.jpg')).toBe(PNG);
    expect(resolve('other.jpg')).toBeUndefined();
    expect(resolve('100%.jpg')).toBeUndefined();
  });
});

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
  ),
  (character) => character.charCodeAt(0),
);
