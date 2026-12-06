import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { lookup, lookupOne, MAX_LINES } from './logic';
import { s } from './strings';
import { ALIASES, mimeIndex } from './table';

function table(text: string): string[][] {
  const section = lookup(text).sections[0];
  if (section?.kind !== 'table') throw new Error('no table');
  return section.rows;
}

describe('lookupOne', () => {
  it('reads extensions in every pasted form', () => {
    for (const query of [
      'png',
      '.png',
      '.PNG',
      'photo.final.png',
      'C:\\pics\\a.png',
      '/tmp/b.png',
    ]) {
      const result = lookupOne(query);
      expect(result.kind).toBe('extension');
      expect(result.kind === 'extension' && result.types).toEqual(['image/png']);
    }
  });

  it('reads MIME types, ignoring case and parameters', () => {
    expect(lookupOne('Image/PNG')).toMatchObject({
      kind: 'type',
      type: 'image/png',
      exts: ['png'],
    });
    expect(lookupOne('text/html; charset=utf-8')).toMatchObject({
      kind: 'type',
      type: 'text/html',
    });
    expect(lookupOne('application/x-unheard-of')).toMatchObject({ kind: 'type', exts: null });
  });

  it('maps unregistered names to the registered type', () => {
    expect(lookupOne('audio/mp3')).toMatchObject({
      type: 'audio/mpeg',
      alias: 'audio/mp3',
      exts: ['mp3', 'mpga', 'mp2'],
    });
    expect(lookupOne('image/jpg')).toMatchObject({ type: 'image/jpeg' });
  });

  it('expands wildcards', () => {
    const result = lookupOne('font/*');
    expect(result.kind === 'wildcard' && result.types).toEqual([
      'font/collection',
      'font/otf',
      'font/ttf',
      'font/woff',
      'font/woff2',
    ]);
  });

  it('lists every type for a shared extension, the preferred one first', () => {
    const ts = lookupOne('.ts');
    expect(ts.kind === 'extension' && ts.types).toEqual(['video/mp2t', 'text/x-typescript']);
    const exe = lookupOne('setup.exe');
    expect(exe.kind === 'extension' && exe.types[0]).toBe(
      'application/vnd.microsoft.portable-executable',
    );
    const xml = lookupOne('xml');
    expect(xml.kind === 'extension' && xml.types).toEqual(['application/xml', 'text/xml']);
  });

  it('refuses text that is neither', () => {
    expect(() => lookupOne('hello world')).toThrow(s.notAQuery('hello world'));
    expect(() => lookupOne('.')).toThrow(ToolError);
    expect(() => lookupOne('😀')).toThrow(ToolError);
  });
});

describe('lookup', () => {
  it('answers each line as rows of one table', () => {
    expect(table('.webp\napplication/pdf\n\n  report.DOCX  ')).toEqual([
      ['.webp', 'image/webp', '.webp'],
      ['application/pdf', 'application/pdf', '.pdf'],
      [
        'report.DOCX',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.docx',
      ],
    ]);
    expect(lookup('.webp\napplication/pdf').summary).toEqual({ tone: 'ok', text: s.summary(2, 2) });
  });

  it('reports what it does not know, line by line', () => {
    const readout = lookup('.xyz\nnot a thing\n.png');
    expect(readout.summary).toEqual({ tone: 'info', text: s.summary(1, 3) });
    expect(
      readout.sections
        .filter((x) => x.kind === 'note')
        .map((x) => (x.kind === 'note' ? x.text : '')),
    ).toEqual([s.unknownNote('.xyz'), s.notAQuery('not a thing')]);
    expect(lookup('.xyz').summary).toEqual({ tone: 'warn', text: s.summary(0, 1) });
  });

  it('notes aliases and wildcard counts', () => {
    const readout = lookup('audio/mp3\nimage/*');
    const notes = readout.sections.flatMap((x) => (x.kind === 'note' ? [x.text] : []));
    expect(notes[0]).toBe(s.aliasNote('audio/mp3', 'audio/mpeg'));
    expect(notes[1]).toMatch(/^image\/\* matches \d+ types/);
  });

  it('reads a relative path as a file name, not as an unknown MIME type', () => {
    expect(table('photos/holiday.png')).toEqual([['photos/holiday.png', 'image/png', '.png']]);
    expect(table('text/x-unknown-thing')).toEqual([['text/x-unknown-thing', s.notFound, '']]);
  });

  it('lists every type a wildcard matches, as many as its note counts', () => {
    const { types } = mimeIndex();
    const count = types.filter((t) => t.startsWith('application/')).length;
    expect(count).toBeGreaterThan(60);
    expect(table('application/*')).toHaveLength(count);
  });

  it('is empty for blank input and refuses too many lines', () => {
    expect(lookup('')).toEqual({ sections: [] });
    expect(lookup(' \n\t\n')).toEqual({ sections: [] });
    expect(() => lookup('.png\n'.repeat(MAX_LINES + 1))).toThrow(s.tooManyLines(MAX_LINES));
    expect(table('.png\n'.repeat(MAX_LINES))).toHaveLength(MAX_LINES);
  });

  it('is safe with keys named like object properties', () => {
    expect(table('__proto__')).toEqual([['__proto__', s.notFound, '']]);
    expect(table('constructor/x')).toEqual([['constructor/x', s.notFound, '']]);
    expect(table('toString')).toEqual([['toString', s.notFound, '']]);
  });
});

describe('table', () => {
  it('is well formed: lowercase types, unique, every alias points at a listed type', () => {
    const { types, extsByType } = mimeIndex();
    expect(new Set(types).size).toBe(types.length);
    for (const type of types) {
      expect(type).toMatch(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/);
      expect(extsByType.get(type)?.length).toBeGreaterThan(0);
    }
    for (const target of Object.values(ALIASES)) expect(types).toContain(target);
    for (const alias of Object.keys(ALIASES)) expect(types).not.toContain(alias);
  });
});
