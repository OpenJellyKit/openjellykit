import { bytesSource } from '@/engines/media-container';
import { describe, expect, it } from 'vitest';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from './index';

describe('test clips', () => {
  it('writes a synthetic H.264 MP4 with a keyframe a second', async () => {
    const out = await demux(bytesSource(await syntheticClip(45, 15, 64, 48)));
    expect(out.facts.video).toMatchObject({ family: 'avc', width: 64, height: 48 });
    expect(out.video?.table.count).toBe(45);
    expect(out.facts.video?.keyframes).toEqual([0, 1, 2]);
    expect(out.facts.duration).toBeCloseTo(3, 5);
  });

  it('writes what a page encoded, from Base64', async () => {
    const description = btoa(
      String.fromCharCode(
        1,
        0x42,
        0xc0,
        0x1e,
        0xff,
        0xe1,
        0,
        4,
        0x67,
        0x42,
        0xc0,
        0x1e,
        1,
        0,
        2,
        0x68,
        0xce,
      ),
    );
    const chunks = Array.from({ length: 10 }, (_, i) => ({
      key: i === 0,
      ts: Math.round((i * 1e6) / 10),
      data: btoa(String.fromCharCode(0, 0, 0, 2, i === 0 ? 0x65 : 0x41, i)),
    }));
    const bytes = await clipFromEncoded({
      codec: 'avc1.42c01e',
      description,
      width: 32,
      height: 24,
      rate: 10,
      chunks,
    });
    const out = await demux(bytesSource(bytes));
    expect(out.video?.table.count).toBe(10);
    expect(out.facts.video).toMatchObject({ width: 32, height: 24 });
  });

  it('writes a VP9 clip, which has no description, into an MP4 the reader opens', async () => {
    const chunks = Array.from({ length: 5 }, (_, i) => ({
      key: i === 0,
      ts: Math.round((i * 1e6) / 5),
      data: btoa(String.fromCharCode(0x82, 0x49, 0x83, 0x42, i)),
    }));
    const bytes = await clipFromEncoded({
      codec: 'vp09.00.10.08',
      description: '',
      width: 32,
      height: 24,
      rate: 5,
      chunks,
    });
    const out = await demux(bytesSource(bytes));
    expect(out.facts.video).toMatchObject({ family: 'vp9', width: 32, height: 24 });
    expect(out.video?.table.count).toBe(5);
  });

  it('gives no clip where there is no video encoder (as in Node)', async () => {
    expect(await encodeClipInPage({ width: 16, height: 16, frames: 2, rate: 1 })).toBeNull();
  });
});
