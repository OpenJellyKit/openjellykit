import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { zipFiles } from './download';

describe('zipFiles', () => {
  it('keeps every file when generated names would collide', async () => {
    const names = ['a.png', 'a.png', 'a (2).png'];
    const files = ['one', 'two', 'three'].map((text, index) => ({
      name: names[index] ?? '',
      blob: new Blob([text]),
    }));
    const zipped = await zipFiles(files);
    const entries = unzipSync(new Uint8Array(await zipped.arrayBuffer()));
    const contents = Object.values(entries).map((bytes) => new TextDecoder().decode(bytes));
    expect(Object.keys(entries)).toHaveLength(3);
    expect(contents.sort()).toEqual(['one', 'three', 'two']);
  });
});
