import { describe, expect, it } from 'vitest';
import {
  acceptAttribute,
  acceptList,
  FILE_KINDS,
  FILE_SIGNALS,
  isAcceptToken,
  kindById,
  kindsForExtension,
  kindsForToken,
  matchesToken,
  TEXT_SIGNALS,
  tokensCover,
} from './file-kinds';
import { matchesAccept } from './files';

describe('the kind table', () => {
  it('has unique ids and no alias that is another kind’s id', () => {
    const ids = FILE_KINDS.map((kind) => kind.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const kind of FILE_KINDS) {
      for (const alias of kind.aliases ?? []) {
        expect(ids, `${kind.id} alias ${alias}`).not.toContain(alias);
      }
    }
  });

  it('writes every id and extension in lower case, without a dot', () => {
    for (const kind of FILE_KINDS) {
      expect(kind.id, kind.id).toMatch(/^[a-z0-9]+\/[a-z0-9.+-]+$/);
      expect(kind.label.length, kind.id).toBeGreaterThan(2);
      for (const extension of kind.extensions) {
        expect(extension, `${kind.id} .${extension}`).toMatch(/^[a-z0-9]+$/);
      }
    }
  });

  it('gives every kind but the unknown one an extension', () => {
    const none = FILE_KINDS.filter((kind) => kind.extensions.length === 0).map((kind) => kind.id);
    expect(none).toEqual(['application/octet-stream']);
  });

  it('looks kinds up by id and by extension', () => {
    expect(kindById('application/pdf')?.label).toBe('PDF document');
    expect(kindById('application/nope')).toBeUndefined();
    expect(kindsForExtension('.JPG').map((kind) => kind.id)).toEqual(['image/jpeg']);
    expect(kindsForExtension('heif').map((kind) => kind.id)).toEqual(['image/heic']);
    expect(kindsForExtension('nope')).toEqual([]);
  });

  it('lists its signals once each', () => {
    expect(new Set(FILE_SIGNALS).size).toBe(FILE_SIGNALS.length);
    expect(new Set(TEXT_SIGNALS).size).toBe(TEXT_SIGNALS.length);
    expect(FILE_SIGNALS).toContain('encrypted');
    expect(TEXT_SIGNALS).toContain('jwt');
  });
});

describe('accept tokens', () => {
  const pdf = kindById('application/pdf')!;
  const png = kindById('image/png')!;
  const svg = kindById('image/svg+xml')!;
  const csv = kindById('text/csv')!;

  it('recognises the five forms and nothing else', () => {
    for (const token of ['application/pdf', 'image/*', 'image:raster', 'textual', '*']) {
      expect(isAcceptToken(token), token).toBe(true);
    }
    for (const token of ['pdf', '.pdf', 'image', 'nonsense/*', 'application/pfd', '', 'IMAGE/*']) {
      expect(isAcceptToken(token), token).toBe(false);
    }
  });

  it('matches kinds', () => {
    expect(matchesToken('*', pdf)).toBe(true);
    expect(matchesToken('application/pdf', pdf)).toBe(true);
    expect(matchesToken('application/pdf', png)).toBe(false);
    expect(matchesToken('image/*', png)).toBe(true);
    expect(matchesToken('image/*', pdf)).toBe(false);
    expect(matchesToken('image:raster', png)).toBe(true);
    expect(matchesToken('image:raster', svg)).toBe(false);
    expect(matchesToken('textual', csv)).toBe(true);
    expect(matchesToken('textual', svg)).toBe(true);
    expect(matchesToken('textual', pdf)).toBe(false);
  });

  it('selects every kind a token covers', () => {
    expect(kindsForToken('*')).toHaveLength(FILE_KINDS.length);
    const raster = kindsForToken('image:raster').map((kind) => kind.id);
    expect(raster).toContain('image/heic');
    expect(raster).not.toContain('image/svg+xml');
  });

  it('knows when one list of tokens covers another token', () => {
    expect(tokensCover(['image/*'], 'image/png')).toBe(true);
    expect(tokensCover(['image/*'], 'image:raster')).toBe(true);
    expect(tokensCover(['image:raster'], 'image/*')).toBe(false);
    expect(tokensCover(['textual'], 'text/csv')).toBe(true);
    expect(tokensCover(['text/csv', 'application/json'], 'textual')).toBe(false);
    expect(tokensCover(['*'], 'application/pdf')).toBe(true);
    expect(tokensCover(['application/pdf'], '*')).toBe(false);
  });
});

describe('acceptList', () => {
  it('expands a kind to its type, aliases and dotted extensions', () => {
    expect(acceptList(['image/jpeg'])).toEqual([
      'image/jpeg',
      'image/pjpeg',
      '.jpg',
      '.jpeg',
      '.jfif',
    ]);
    expect(acceptAttribute(['application/pdf'])).toBe('application/pdf,application/x-pdf,.pdf');
  });

  it('keeps wildcards as wildcards and adds the extensions too', () => {
    const list = acceptList(['image/*']);
    expect(list[0]).toBe('image/*');
    expect(list).toContain('.heic');
    expect(list).toContain('.svg');
  });

  it('means "any file" by an empty list', () => {
    expect(acceptList(['*'])).toEqual([]);
    expect(acceptList(['application/pdf', '*'])).toEqual([]);
  });

  it('gives a list the file picker check understands, even for a file with no type', () => {
    const list = acceptList(['image:raster']);
    const named = (name: string, type = '') => ({ name, type }) as File;
    expect(matchesAccept(named('photo.HEIC'), list)).toBe(true);
    expect(matchesAccept(named('photo.bin', 'image/png'), list)).toBe(true);
    expect(matchesAccept(named('drawing.svg', 'image/svg+xml'), list)).toBe(false);
    expect(matchesAccept(named('notes.txt', 'text/plain'), list)).toBe(false);
    expect(matchesAccept(named('data.yaml'), acceptList(['textual']))).toBe(true);
  });
});
