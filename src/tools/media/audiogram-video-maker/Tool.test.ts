// @vitest-environment jsdom
/* eslint-disable react/no-children-prop -- this file has no JSX */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as VideoRender from '@/engines/video-render';
import { ToolRuntimeProvider, type ToolRuntime } from '@/ui';
import Tool from './Tool';

/*
 * A preset of this tool can open it on MP4 (a page whose title promises MP4). Started that way,
 * it must be on MP4, and where this browser cannot put sound in an MP4 it must say so before any
 * work, offer the format that keeps the sound, and never switch or drop the sound on its own.
 */

const probe = vi.hoisted(() => ({ caps: null as VideoRender.RenderCapabilities | null }));
const covers = vi.hoisted(() => ({
  read: null as ((file: File, side: number) => Promise<HTMLCanvasElement>) | null,
  // The width of the cover each preview was painted with, at the moment it was painted.
  painted: [] as Array<number | null>,
}));

vi.mock('@/engines/video-render', async (original) => ({
  ...(await original<typeof VideoRender>()),
  probeRenderCapabilities: () => Promise.resolve(probe.caps),
}));

vi.mock('./render', () => ({
  readClip: () =>
    Promise.resolve({
      audio: { sampleRate: 48_000, channels: [new Float32Array(48_000 * 4)] },
      seconds: 4,
      levels: new Float32Array(120).fill(0.5),
    }),
  readCover: (file: File, side: number) =>
    covers.read ? covers.read(file, side) : Promise.reject(new Error('no cover in this test')),
  createPainter: (input: { cover: HTMLCanvasElement | null }) => {
    covers.painted.push(input.cover ? input.cover.width : null);
    return () => undefined;
  },
  makeAudiogram: () => Promise.reject(new Error('not made in this test')),
}));

const H264 = { avc: 'avc1.640028', vp9: 'vp09.00.40.08', vp8: 'vp8' };
const EVERYTHING: VideoRender.RenderCapabilities = {
  video: H264,
  audio: {
    aac: { codec: 'mp4a.40.2', sampleRate: 48_000 },
    opus: { codec: 'opus', sampleRate: 48_000 },
  },
  recorder: { withSound: [], silent: [] },
};
const NO_AAC: VideoRender.RenderCapabilities = {
  video: H264,
  audio: { opus: { codec: 'opus', sampleRate: 48_000 } },
  recorder: { withSound: ['video/webm;codecs=vp8,opus'], silent: ['video/webm;codecs=vp8'] },
};

const onMp4: ToolRuntime = {
  id: 'media/mp3-to-mp4',
  title: 'MP3 to MP4',
  host: 'media/audiogram-video-maker',
  initialValues: { format: 'mp4' },
};

let root: Root;
let container: HTMLElement;

async function open(runtime: ToolRuntime, caps: VideoRender.RenderCapabilities) {
  probe.caps = caps;
  await act(async () => {
    root.render(
      createElement(ToolRuntimeProvider, { value: runtime, children: createElement(Tool) }),
    );
  });
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  const clip = new File([new Uint8Array(64)], 'episode.mp3', { type: 'audio/mpeg' });
  Object.defineProperty(input, 'files', { value: [clip], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // The clip is read and the capabilities probed asynchronously.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function chosenFormat() {
  const checked = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(
    (radio) => radio.checked && (radio.value === 'mp4' || radio.value === 'webm'),
  );
  return checked.map((radio) => radio.value);
}

function makeButton() {
  const button = [...container.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === 'Make video',
  );
  if (!button) throw new Error('no Make video button');
  return button;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  covers.read = null;
  covers.painted = [];
  window.history.replaceState(null, '', '/media/mp3-to-mp4/');
  // jsdom has no canvas: the preview is simply not painted.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('opened with MP4 as its starting format', () => {
  it('is on MP4 and ready to make it where the browser encodes MP4 with sound', async () => {
    await open(onMp4, EVERYTHING);
    expect(chosenFormat()).toEqual(['mp4']);
    expect(container.textContent).toContain('episode.mp3 (0:04)');
    expect(container.textContent).not.toContain('cannot encode sound');
    expect(makeButton().disabled).toBe(false);
  });

  it('says MP4 cannot keep the sound here, offers WebM, and changes nothing by itself', async () => {
    await open(onMp4, NO_AAC);
    expect(chosenFormat()).toEqual(['mp4']);
    expect(container.textContent).toContain('This browser cannot encode sound for an MP4 file.');
    expect(container.textContent).toContain('Choose WebM to keep the sound');
    expect(makeButton().disabled).toBe(true);
  });

  it('says it is the sound, not the picture, that sends a video encoder to real time', async () => {
    const noSoundEncoder: VideoRender.RenderCapabilities = {
      video: { avc: 'avc1.42E028' },
      audio: {},
      recorder: { withSound: ['video/mp4;codecs=avc1,mp4a.40.2'], silent: ['video/mp4'] },
    };
    await open(onMp4, noSoundEncoder);
    expect(chosenFormat()).toEqual(['mp4']);
    expect(container.textContent).toContain(
      'This browser cannot encode the picture and the sound together in either format, so the video is recorded as it plays, with the sound',
    );
    expect(container.textContent).not.toContain('no video encoder');
    expect(makeButton().disabled).toBe(false);
  });

  it('says the same, truthfully, where the picture encodes in one format and the sound in the other', async () => {
    // H.264 (MP4 only) and Opus (WebM only): the sound can be encoded, just not beside the picture.
    const split: VideoRender.RenderCapabilities = {
      video: { avc: 'avc1.42E028' },
      audio: { opus: { codec: 'opus', sampleRate: 48_000 } },
      recorder: { withSound: ['video/webm;codecs=vp8,opus'], silent: ['video/webm'] },
    };
    await open(onMp4, split);
    expect(container.textContent).toContain(
      'This browser cannot encode the picture and the sound together in either format, so the video is recorded as it plays, with the sound',
    );
    expect(container.textContent).not.toContain('cannot encode the sound for either format');
    expect(container.textContent).not.toContain('no video encoder');
    expect(makeButton().disabled).toBe(false);
  });

  it('takes its starting format from the page, not only the default', async () => {
    await open({ ...onMp4, initialValues: { format: 'webm' } }, NO_AAC);
    expect(chosenFormat()).toEqual(['webm']);
    expect(container.textContent).not.toContain('cannot encode sound');
    expect(makeButton().disabled).toBe(false);
  });
});

describe('the cover read for the preview', () => {
  it('is never painted after it has been let go, when the size goes away and comes back', async () => {
    // A drawing surface that accepts anything, so the preview is painted.
    const surface = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      surface as unknown as CanvasRenderingContext2D,
    );
    const pending: Array<{ side: number; resolve: (canvas: HTMLCanvasElement) => void }> = [];
    covers.read = (_file, side) =>
      new Promise((resolve) => {
        pending.push({ side, resolve });
      });
    const settle = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

    await open(onMp4, EVERYTHING);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    const image = new File([new Uint8Array(64)], 'cover.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [image], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();

    const first = pending.at(-1);
    if (!first) throw new Error('the cover was not read');
    const square = document.createElement('canvas');
    square.width = first.side;
    square.height = first.side;
    await act(async () => first.resolve(square));
    await settle();
    expect(covers.painted).toContain(first.side);

    const size = [...container.querySelectorAll('select')].find((select) =>
      [...select.options].some((option) => option.value === 'portrait-1080'),
    );
    if (!size) throw new Error('no size control');
    const choose = (value: string) =>
      act(async () => {
        size.value = value;
        size.dispatchEvent(new Event('change', { bubbles: true }));
      });

    // Away to another size, whose cover is still being read, and straight back.
    await choose('portrait-1080');
    await settle();
    expect(pending.at(-1)?.side).not.toBe(first.side);
    covers.painted = [];
    await choose('square-1080');
    await settle();

    // The first cover was let go (0 × 0) when the size changed: painting it would fail.
    expect(square.width).toBe(0);
    expect(covers.painted).not.toContain(0);
    expect(covers.painted.length).toBeGreaterThan(0);
  });
});
