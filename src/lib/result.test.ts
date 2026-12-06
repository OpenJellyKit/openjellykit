import { describe, expect, it } from 'vitest';
import { isRasterImage, renameFile, sizeStory, splitFileName } from './result';

describe('splitFileName', () => {
  it('splits at the last dot and keeps the capitals', () => {
    expect(splitFileName('report.final.pdf')).toEqual({ stem: 'report.final', extension: '.pdf' });
    expect(splitFileName('SCAN.PDF')).toEqual({ stem: 'SCAN', extension: '.PDF' });
  });

  it('treats a name without a usable extension as all stem', () => {
    expect(splitFileName('README')).toEqual({ stem: 'README', extension: '' });
    expect(splitFileName('.gitignore')).toEqual({ stem: '.gitignore', extension: '' });
    expect(splitFileName('trailing.')).toEqual({ stem: 'trailing.', extension: '' });
    expect(splitFileName('')).toEqual({ stem: '', extension: '' });
  });
});

describe('renameFile', () => {
  it('keeps the extension whatever is typed', () => {
    expect(renameFile('report-merged.pdf', 'Annual report')).toBe('Annual report.pdf');
    expect(renameFile('report-merged.pdf', 'summary.docx')).toBe('summary.docx.pdf');
  });

  it('does not double an extension the person typed too', () => {
    expect(renameFile('photo.JPG', 'holiday.jpg')).toBe('holiday.JPG');
    expect(renameFile('photo.jpg', 'holiday.jpg.jpg')).toBe('holiday.jpg.jpg');
  });

  it('drops characters no file system takes, and tidies spaces', () => {
    expect(renameFile('a.txt', '  my / new \\ name:  v2?  ')).toBe('my new name v2.txt');
    expect(renameFile('a.txt', 'tab\there\nand\u0000null')).toBe('tabhereandnull.txt');
    expect(renameFile('a.txt', '<script>*|"')).toBe('script.txt');
  });

  it('cannot be used to climb out of the folder or hide the file', () => {
    expect(renameFile('a.pdf', '../../etc/passwd')).toBe('etcpasswd.pdf');
    expect(renameFile('a.pdf', '.hidden')).toBe('hidden.pdf');
    expect(renameFile('a.pdf', 'ends with dots...')).toBe('ends with dots.pdf');
  });

  it('answers null when nothing usable was typed', () => {
    expect(renameFile('a.pdf', '')).toBeNull();
    expect(renameFile('a.pdf', '   ')).toBeNull();
    expect(renameFile('a.pdf', '///')).toBeNull();
    expect(renameFile('a.pdf', '.pdf')).toBeNull();
    expect(renameFile('a.pdf', '...')).toBeNull();
  });

  it('cuts a very long name, never through an emoji', () => {
    const name = renameFile('a.png', '😀'.repeat(500));
    expect(name).toBe(`${'😀'.repeat(120)}.png`);
    expect(renameFile('a.png', 'x'.repeat(10_000))).toHaveLength(124);
  });

  it('renames by the last segment of a name with folders, and keeps other scripts', () => {
    expect(renameFile('docs/2026/a.md', 'notes')).toBe('notes.md');
    expect(renameFile('a.pdf', 'отчёт 2026')).toBe('отчёт 2026.pdf');
    expect(renameFile('README', 'LICENSE')).toBe('LICENSE');
  });
});

describe('sizeStory', () => {
  const file = (name: string, size: number) => ({ name, size });

  it('gives a percentage when each file came out in its own format', () => {
    expect(
      sizeStory([{ input: file('photo.jpg', 5_200_000), outputs: [file('photo.jpg', 3_430_000)] }]),
    ).toEqual({ kind: 'change', before: 5_200_000, after: 3_430_000, percent: -34 });
    expect(
      sizeStory([
        { input: file('a.JPEG', 1000), outputs: [file('a-small.jpg', 500)] },
        { input: file('b.png', 1000), outputs: [file('b-small.png', 1000)] },
      ]),
    ).toEqual({ kind: 'change', before: 2000, after: 1500, percent: -25 });
  });

  it('reports growth as growth', () => {
    expect(
      sizeStory([{ input: file('a.png', 1000), outputs: [file('a-2x.png', 4000)] }]),
    ).toMatchObject({ kind: 'change', percent: 300 });
  });

  it('gives no percentage after a conversion', () => {
    expect(sizeStory([{ input: file('a.png', 1000), outputs: [file('a.webp', 200)] }])).toEqual({
      kind: 'sizes',
      before: 1000,
      after: 200,
    });
    // One converted file among compressed ones is enough to make the total unlike.
    expect(
      sizeStory([
        { input: file('a.jpg', 1000), outputs: [file('a.jpg', 500)] },
        { input: file('b.png', 1000), outputs: [file('b.jpg', 100)] },
      ]),
    ).toMatchObject({ kind: 'sizes' });
  });

  it('gives no percentage after a split or an extraction: 157 KB of PDF is not 7 MB of pictures', () => {
    expect(
      sizeStory([
        {
          input: file('scan.pdf', 157_000),
          outputs: Array.from({ length: 20 }, (_, index) => file(`page-${index}.png`, 350_000)),
        },
      ]),
    ).toEqual({ kind: 'made', count: 20, after: 7_000_000 });
    expect(
      sizeStory([
        { input: file('a.pdf', 1000), outputs: [file('a-1.pdf', 50), file('a-2.pdf', 50)] },
      ]),
    ).toEqual({ kind: 'made', count: 2, after: 100 });
  });

  it('falls back to the type when names have no extension', () => {
    expect(
      sizeStory([
        {
          input: { name: 'clip', type: 'audio/wav', size: 100 },
          outputs: [{ name: 'clip-trimmed', type: 'audio/wav', size: 40 }],
        },
      ]),
    ).toMatchObject({ kind: 'change', percent: -60 });
    expect(
      sizeStory([
        {
          input: { name: 'clip', type: 'audio/wav', size: 100 },
          outputs: [{ name: 'clip', type: 'audio/mpeg', size: 10 }],
        },
      ]),
    ).toMatchObject({ kind: 'sizes' });
  });

  it('has nothing to say about nothing, and never divides by an empty input', () => {
    expect(sizeStory([])).toBeNull();
    expect(sizeStory([{ input: file('a.png', 10), outputs: [] }])).toBeNull();
    expect(sizeStory([{ input: file('empty.txt', 0), outputs: [file('empty.txt', 0)] }])).toEqual({
      kind: 'sizes',
      before: 0,
      after: 0,
    });
  });
});

describe('isRasterImage', () => {
  it('is true for pictures made of pixels, by type or by name', () => {
    expect(isRasterImage({ name: 'a.png', type: 'image/png' })).toBe(true);
    expect(isRasterImage({ name: 'a.webp' })).toBe(true);
    expect(isRasterImage({ name: 'download', type: 'image/jpeg' })).toBe(true);
  });

  it('is false for drawings and for everything else', () => {
    expect(isRasterImage({ name: 'logo.svg', type: 'image/svg+xml' })).toBe(false);
    expect(isRasterImage({ name: 'logo.svg' })).toBe(false);
    expect(isRasterImage({ name: 'a.pdf', type: 'application/pdf' })).toBe(false);
    expect(isRasterImage({ name: 'mystery' })).toBe(false);
  });
});
