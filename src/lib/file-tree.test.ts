import { describe, expect, it } from 'vitest';
import {
  fromFiles,
  isSystemFile,
  MAX_SET_FILES,
  namePasted,
  readDropped,
  type EntryLike,
} from './file-tree';

const file = (name: string, relativePath = '') => {
  const made = new File(['x'], name);
  if (relativePath) Object.defineProperty(made, 'webkitRelativePath', { value: relativePath });
  return made;
};

function fileEntry(name: string, fails = false): EntryLike {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file: (resolve, reject) => (fails ? reject(new Error('gone')) : resolve(file(name))),
  };
}

/** A directory whose children arrive in batches, as a browser hands them over. */
function folder(name: string, children: EntryLike[], batch = 2): EntryLike {
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      let offset = 0;
      return {
        readEntries: (resolve) => {
          const next = children.slice(offset, offset + batch);
          offset += batch;
          resolve(next);
        },
      };
    },
  };
}

describe('system files', () => {
  it('are recognised by name, wherever they are', () => {
    for (const path of [
      '.DS_Store',
      'Photos/.DS_Store',
      'Thumbs.db',
      'a/b/desktop.ini',
      '._photo.jpg',
      '__MACOSX/a.jpg',
      'x/__MACOSX/y/a.jpg',
    ]) {
      expect(isSystemFile(path), path).toBe(true);
    }
    for (const path of [
      'photo.jpg',
      '.env',
      '.gitignore',
      'DS_Store.txt',
      'my__MACOSX/a.jpg',
      'a/thumbs.db.txt',
    ]) {
      expect(isSystemFile(path), path).toBe(false);
    }
  });
});

describe('a dropped folder', () => {
  it('is walked, every file keeping its path inside it', async () => {
    const tree = folder('Photos', [
      fileEntry('a.jpg'),
      folder('2026', [fileEntry('b.jpg'), fileEntry('c.jpg')]),
      fileEntry('d.jpg'),
    ]);
    const result = await readDropped([tree], []);
    expect(result.fromFolder).toBe(true);
    expect(result.items.map((item) => item.relativePath).sort()).toEqual([
      'Photos/2026/b.jpg',
      'Photos/2026/c.jpg',
      'Photos/a.jpg',
      'Photos/d.jpg',
    ]);
    expect(result.truncated).toBe(false);
  });

  it('reads a directory to the end, however many batches that takes', async () => {
    const many = Array.from({ length: 250 }, (_, index) => fileEntry(`${index}.txt`));
    const result = await readDropped([folder('big', many, 100)], []);
    expect(result.items).toHaveLength(250);
  });

  it('skips and counts what operating systems leave behind', async () => {
    const tree = folder('Photos', [
      fileEntry('.DS_Store'),
      fileEntry('a.jpg'),
      fileEntry('._a.jpg'),
      folder('__MACOSX', [fileEntry('junk')]),
      fileEntry('Thumbs.db'),
    ]);
    const result = await readDropped([tree], []);
    expect(result.items.map((item) => item.file.name)).toEqual(['a.jpg']);
    expect(result.system).toBe(3);
  });

  it('gives a file dropped beside a folder no path', async () => {
    const result = await readDropped(
      [fileEntry('loose.pdf'), folder('F', [fileEntry('in.pdf')])],
      [],
    );
    expect(result.items).toEqual([
      expect.objectContaining({ file: expect.objectContaining({ name: 'loose.pdf' }) }),
      expect.objectContaining({ relativePath: 'F/in.pdf' }),
    ]);
    expect(result.items[0]?.relativePath).toBeUndefined();
  });

  it('stops at the file limit and says there was more', async () => {
    const many = Array.from({ length: 30 }, (_, index) => fileEntry(`${index}.txt`));
    const result = await readDropped([folder('big', many, 7)], [], { maxFiles: 10 });
    expect(result.items).toHaveLength(10);
    expect(result.truncated).toBe(true);
  });

  it('stops at the depth limit', async () => {
    let tree = folder('deepest', [fileEntry('bottom.txt')]);
    for (let level = 0; level < 30; level += 1)
      tree = folder(`level${level}`, [fileEntry(`at${level}.txt`), tree]);
    const result = await readDropped([tree], [], { maxDepth: 5 });
    expect(result.items).toHaveLength(5);
    expect(result.truncated).toBe(true);
  });

  it('keeps going past a file that cannot be opened and a directory that cannot be listed', async () => {
    const broken: EntryLike = {
      isFile: false,
      isDirectory: true,
      name: 'locked',
      createReader: () => ({ readEntries: (_resolve, reject) => reject(new Error('denied')) }),
    };
    const result = await readDropped(
      [folder('F', [fileEntry('gone.txt', true), broken, fileEntry('ok.txt')])],
      [],
    );
    expect(result.items.map((item) => item.file.name)).toEqual(['ok.txt']);
  });

  it('does not list a million names to learn the limit was passed', async () => {
    let asked = 0;
    const endless: EntryLike = {
      isFile: false,
      isDirectory: true,
      name: 'endless',
      createReader: () => ({
        readEntries: (resolve) => {
          asked += 1;
          resolve(Array.from({ length: 100 }, (_, index) => fileEntry(`${asked}-${index}.txt`)));
        },
      }),
    };
    const result = await readDropped([endless], []);
    expect(result.items).toHaveLength(MAX_SET_FILES);
    expect(result.truncated).toBe(true);
    expect(asked).toBeLessThan(30);
  });
});

describe('a drop with no folders, or no entries at all', () => {
  it('uses the plain file list', async () => {
    const files = [file('a.pdf'), file('b.pdf')];
    expect((await readDropped([null, null], files)).items.map((item) => item.file)).toEqual(files);
    expect((await readDropped([], files)).items).toHaveLength(2);
    expect((await readDropped([fileEntry('a.pdf')], files)).items.map((item) => item.file)).toEqual(
      files,
    );
    expect((await readDropped([], files)).fromFolder).toBe(false);
  });
});

describe('a list of files', () => {
  it('takes the path a folder picker gave each file', () => {
    const result = fromFiles([
      file('a.jpg', 'Trip/a.jpg'),
      file('.DS_Store', 'Trip/.DS_Store'),
      file('b.jpg', 'Trip/day 2/b.jpg'),
    ]);
    expect(result.fromFolder).toBe(true);
    expect(result.system).toBe(1);
    expect(result.items.map((item) => item.relativePath)).toEqual([
      'Trip/a.jpg',
      'Trip/day 2/b.jpg',
    ]);
  });

  it('keeps plain files plain, and stops at the limit', () => {
    const many = Array.from({ length: 12 }, (_, index) => file(`${index}.txt`));
    const result = fromFiles(many, 10);
    expect(result.items).toHaveLength(10);
    expect(result.truncated).toBe(true);
    expect(result.fromFolder).toBe(false);
    expect(result.items[0]?.relativePath).toBeUndefined();
    expect(fromFiles([])).toEqual({ items: [], system: 0, truncated: false, fromFolder: false });
  });
});

describe('a pasted image', () => {
  const at = new Date(2026, 11, 5, 9, 7);

  it('gets a name that says what and when, in local time', () => {
    const pasted = namePasted(
      new File(['png'], 'image.png', { type: 'image/png', lastModified: 5 }),
      at,
    );
    expect(pasted.name).toBe('pasted-image-2026-12-05-0907.png');
    expect(pasted.type).toBe('image/png');
    expect(pasted.lastModified).toBe(5);
    expect(pasted.size).toBe(3);
    expect(namePasted(new File(['x'], 'IMAGE.JPG'), at).name).toBe(
      'pasted-image-2026-12-05-0907.jpg',
    );
  });

  it('keeps a name somebody gave it', () => {
    for (const name of [
      'holiday.png',
      'image.pdf',
      'image (1).png',
      'my image.png',
      'image.png.txt',
    ]) {
      const original = new File(['x'], name);
      expect(namePasted(original, at)).toBe(original);
    }
  });
});
