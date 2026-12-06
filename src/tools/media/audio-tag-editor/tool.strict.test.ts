// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { silentMp3 } from './logic';
import AudioTagEditor from './Tool';

/*
 * The development build runs every effect's cleanup once and then mounts again
 * (StrictMode). The editor must still show a cover after that.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const latin1 = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const safe = (n: number) => [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127];

function png(size = 64): number[] {
  const out = new Array<number>(size).fill(0);
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((byte, i) => (out[i] = byte));
  for (let i = 8; i < size; i++) out[i] = (i * 7) & 255;
  return out;
}

/** An MP3 whose ID3v2.3 tag carries a front-cover PNG. */
function mp3WithCover(): File {
  const body = [0, ...latin1('image/png'), 0, 3, 0, ...png()];
  const frame = [...latin1('APIC'), ...be32(body.length), 0, 0, ...body];
  const tagBody = [...frame, ...new Array<number>(16).fill(0)];
  const tag = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, ...safe(tagBody.length), ...tagBody]);
  return new File([tag, silentMp3(40)] as BlobPart[], 'song.mp3', { type: 'audio/mpeg' });
}

let root: Root;
let container: HTMLElement;
let urls: number;

beforeEach(() => {
  urls = 0;
  Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test/${++urls}`),
    revokeObjectURL: vi.fn(),
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function settle() {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    if (container.querySelector('img')) return;
  }
}

describe('the audio tag editor under StrictMode', () => {
  it('shows the cover of an MP3 opened after the double mount', async () => {
    act(() => root.render(createElement(StrictMode, null, createElement(AudioTagEditor))));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    Object.defineProperty(input!, 'files', { value: [mp3WithCover()], configurable: true });
    act(() => {
      input!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    expect(image!.getAttribute('src')).toMatch(/^blob:test\//);
    expect(image!.getAttribute('alt')).toBe('Cover art for song.mp3');
  });
});
