import { bytesSource } from '@/engines/media-container';
import {
  demux,
  NO_CAPABILITIES,
  planJob,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type Capabilities,
  type Rotation,
  type SourceFacts,
} from '@/engines/video-transcode';
import { describe, expect, it } from 'vitest';
import { describeFacts, outputName, progressLabel, requestFor } from './logic';
import type { Options } from './options';
import { s } from './strings';

const AVCC = new Uint8Array([
  1, 0x64, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x1f, 1, 0, 2, 0x68, 0xee,
]);

async function clip(rotation: Rotation): Promise<Uint8Array> {
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 128, height: 72, matrix: rotationMatrix(rotation) },
      config: { codec: 'avc1.64001f', description: AVCC, codedWidth: 128, codedHeight: 72 },
      samples: Array.from({ length: 20 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 2, i === 0 ? 0x65 : 0x41, i]),
        key: i === 0,
        pts: i / 10,
        duration: 1 / 10,
      })),
    },
    audio: {
      spec: { codec: 'aac', sampleRate: 48000, channels: 2 },
      config: { codec: 'mp4a.40.2', description: new Uint8Array([0x11, 0x90]) },
      samples: Array.from({ length: 94 }, (_, i) => ({
        data: new Uint8Array([0x21, i]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: 1024 / 48000,
      })),
    },
  });
}

const options = (over: Partial<Options>): Options => ({
  rotate: '90',
  flip: 'none',
  how: 'setting',
  ...over,
});

async function rotate(rotation: Rotation, over: Partial<Options>) {
  const source = bytesSource(await clip(rotation));
  const input = await demux(source);
  const plan = planJob(input.facts, requestFor(options(over)), NO_CAPABILITIES);
  const parts = await runPlan(source, input.facts, input, plan);
  const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
  return { plan, output: await demux(bytesSource(bytes)) };
}

const ENCODERS: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.64001f', hardware: false } },
  encodeAudio: {},
};

describe('rotate-flip-video', () => {
  it('turns by the setting, adding to the turn the file already has', async () => {
    for (const [had, add, expected] of [
      [0, '90', 90],
      [90, '90', 180],
      [90, '270', 0],
      [270, '180', 90],
      [180, '180', 0],
    ] as const) {
      const { plan, output } = await rotate(had, { rotate: add });
      expect(plan.lossless).toBe(true);
      expect(output.facts.video?.rotation).toBe(expected);
      expect(output.video?.table.count).toBe(20);
      expect(output.facts.audio?.family).toBe('aac'); // the sound is kept, copied
    }
  });

  it('builds the request: flips and baked turns re-encode, nothing at all is refused', () => {
    expect(requestFor(options({}))).toMatchObject({
      rotate: 90,
      flip: 'none',
      bakeRotation: false,
    });
    expect(requestFor(options({ how: 'pixels' }))).toMatchObject({ bakeRotation: true });
    expect(requestFor(options({ rotate: '0', flip: 'horizontal' }))).toMatchObject({
      rotate: 0,
      flip: 'horizontal',
      bakeRotation: false,
    });
    expect(() => requestFor(options({ rotate: '0' }))).toThrow(s.nothingToDo);
  });

  it('plans a flip as a re-encode with the picture mirrored, and refuses it without WebCodecs', () => {
    const facts: SourceFacts = {
      container: 'mov',
      demuxed: true,
      notDemuxed: null,
      duration: 4,
      size: 4_000_000,
      video: {
        codec: 'avc1.64001f',
        family: 'avc',
        width: 1920,
        height: 1080,
        rotation: 90,
        mirrored: false,
        matrix: rotationMatrix(90),
        frameRate: 30,
        bitRate: 8_000_000,
        frameCount: 120,
        keyframes: [0, 1, 2, 3],
        colorSpace: null,
      },
      audio: null,
    };
    const plan = planJob(facts, requestFor(options({ rotate: '0', flip: 'horizontal' })), ENCODERS);
    // The file's own quarter turn is baked in with the mirror: portrait out.
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1080, height: 1920, rotation: 0 });
    expect(progressLabel(plan)).toBe(s.reencoding);
    expect(() =>
      planJob(facts, requestFor(options({ flip: 'vertical' })), NO_CAPABILITIES),
    ).toThrow('This browser cannot re-encode video.');
  });

  it('labels a setting turn as copying even when only the sound is re-encoded', async () => {
    const input = await demux(bytesSource(await clip(0)));
    const facts = {
      ...input.facts,
      audio: { ...input.facts.audio!, codec: 'sowt', family: 'other' as const },
    };
    const caps: Capabilities = {
      ...ENCODERS,
      encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
    };
    const plan = planJob(facts, requestFor(options({})), caps);
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio.mode).toBe('encode');
    expect(progressLabel(plan)).toBe(s.copying);
  });

  it('names outputs by what was done', () => {
    expect(outputName('IMG_0042.MOV', options({}), 'mp4')).toBe('IMG_0042-rotated.mp4');
    expect(outputName('a.webm', options({ rotate: '0', flip: 'vertical' }), 'webm')).toBe(
      'a-flipped.webm',
    );
    expect(outputName('видео.mp4', options({ flip: 'horizontal' }), 'mp4')).toBe(
      'видео-rotated-flipped.mp4',
    );
  });

  it('describes the turn a file already has', async () => {
    const input = await demux(bytesSource(await clip(270)));
    expect(describeFacts(input.facts)).toBe('0:02, shown turned 270°');
    const straight = await demux(bytesSource(await clip(0)));
    expect(describeFacts(straight.facts)).toBe('0:02');
  });
});
