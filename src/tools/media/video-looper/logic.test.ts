import { bytesSource } from '@/engines/media-container';
import {
  demux,
  NO_CAPABILITIES,
  planJob,
  presentationTime,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type Capabilities,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import { countOf, describePlan, outputName, planLoop, progressLabel, requestFor } from './logic';
import type { Options } from './options';
import { s } from './strings';

const AVCC = new Uint8Array([
  1, 0x4d, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x4d, 0, 0x1f, 1, 0, 2, 0x68, 0xee,
]);

/** 10 s at 25 fps, a keyframe every 2 s, with AAC sound; samples numbered so they can be told apart. */
async function clip(): Promise<Uint8Array> {
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 160, height: 90, matrix: rotationMatrix(0) },
      config: { codec: 'avc1.4d001f', description: AVCC, codedWidth: 160, codedHeight: 90 },
      samples: Array.from({ length: 250 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 3, i % 50 === 0 ? 0x65 : 0x41, i & 0xff, i >> 8]),
        key: i % 50 === 0,
        pts: i / 25,
        duration: 1 / 25,
      })),
    },
    audio: {
      spec: { codec: 'aac', sampleRate: 48000, channels: 2 },
      config: { codec: 'mp4a.40.2', description: new Uint8Array([0x11, 0x90]) },
      samples: Array.from({ length: 469 }, (_, i) => ({
        data: new Uint8Array([0x21, i & 0xff, i >> 8]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: 1024 / 48000,
      })),
    },
  });
}

const options = (over: Partial<Options> = {}): Options => ({
  mode: 'repeat',
  plays: 3,
  bounces: 2,
  start: '0:00',
  end: '',
  cut: 'fast',
  ...over,
});

const CODECS: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.4d001f', hardware: true } },
  encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
};

function texts(sections: ReadoutSection[]): string[] {
  return sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
}

describe('requestFor and countOf', () => {
  it('asks for a repeat with the chosen cut', () => {
    const request = requestFor(options({ start: '2', end: '0:04', plays: 4 }));
    expect(request).toMatchObject({ start: 2, end: 4, cut: 'fast', repeat: 4 });
    expect(request.boomerang).toBeFalsy();
  });

  it('asks for a boomerang with an exact start, whatever the cut field says', () => {
    expect(requestFor(options({ mode: 'boomerang', bounces: 1, cut: 'fast' }))).toMatchObject({
      cut: 'exact',
      boomerang: true,
      repeat: 1,
    });
  });

  it('holds the counts to their ranges', () => {
    expect(countOf({ mode: 'repeat', plays: 1, bounces: 9 })).toBe(2);
    expect(countOf({ mode: 'repeat', plays: 999, bounces: 9 })).toBe(50);
    expect(countOf({ mode: 'boomerang', plays: 9, bounces: 0 })).toBe(1);
    expect(countOf({ mode: 'boomerang', plays: 9, bounces: 2.4 })).toBe(2);
    expect(countOf({ mode: 'repeat', plays: Number.NaN, bounces: 1 })).toBe(2);
  });

  it('names a time it cannot read', () => {
    expect(() => requestFor(options({ start: 'soon' }))).toThrow(ToolError);
  });
});

describe('outputName', () => {
  it('says which loop it is', () => {
    expect(outputName('cat.MOV', false, 'mp4')).toBe('cat-loop.mp4');
    expect(outputName('cat.MOV', true, 'webm')).toBe('cat-boomerang.webm');
  });
});

describe('a repeat, run for real on samples that need no decoding', () => {
  it('writes 2 s three times: 6 s, every frame three times, a keyframe at each start', async () => {
    const source = bytesSource(await clip());
    const input = await demux(source);
    const plan = planJob(
      input.facts,
      requestFor(options({ start: '2', end: '4', plays: 3 })),
      NO_CAPABILITIES,
    );
    expect(plan.lossless).toBe(true);
    expect(progressLabel(plan)).toBe(s.copying);
    expect(plan.outputDuration).toBeCloseTo(6, 6);
    expect(texts(describePlan(plan, input.facts).sections)).toEqual([s.lossless]);
    const parts = await runPlan(source, input.facts, input, plan);
    const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
    const output = await demux(bytesSource(bytes));
    expect(output.facts.duration).toBeCloseTo(6, 2);
    expect(output.video?.table.count).toBe(150);
    expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([
      0, 2, 4,
    ]);
    // Frames 50..99, three times over, in order.
    const table = output.video!.table;
    const numbers = Array.from({ length: table.count }, (_, i) => {
      const at = table.offset[i]!;
      return bytes[at + 5]! | (bytes[at + 6]! << 8);
    });
    const pass = Array.from({ length: 50 }, (_, i) => 50 + i);
    expect(numbers).toEqual([...pass, ...pass, ...pass]);
    // The sound lasts as long as the picture, give or take one packet.
    const audio = output.audio!.table;
    const last = audio.count - 1;
    const end = presentationTime(audio, last) + audio.duration[last]! / audio.timescale;
    expect(Math.abs(end - 6)).toBeLessThan(1024 / 48000 + 1e-3);
  });
});

describe('the plan, in words', () => {
  it('a boomerang re-encodes, plays the sound backwards, and its length is shown', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = planJob(
      input.facts,
      requestFor(options({ mode: 'boomerang', start: '1', end: '3', bounces: 2 })),
      CODECS,
    );
    expect(progressLabel(plan)).toBe(s.boomeranging);
    expect(plan.outputDuration).toBeCloseTo(2 * (4 - 2 / 25), 6);
    const readout = describePlan(plan, input.facts);
    expect(texts(readout.sections)).toEqual([s.boomerangPicture, s.soundReversed]);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe(s.thereAndBack(2));
    expect(s.thereAndBack(1)).toBe('there and back once');
  });

  it('a boomerang without an audio encoder is silent, and says so in words', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = planJob(input.facts, requestFor(options({ mode: 'boomerang', end: '2' })), {
      ...CODECS,
      encodeAudio: {},
    });
    expect(texts(describePlan(plan, input.facts).sections)).toContain(s.soundDropped);
  });

  it('a boomerang needs WebCodecs; where there are none it says so', async () => {
    const input = await demux(bytesSource(await clip()));
    expect(() =>
      planJob(input.facts, requestFor(options({ mode: 'boomerang', end: '2' })), NO_CAPABILITIES),
    ).toThrow('This browser cannot re-encode video.');
  });

  it('a fast cut between keyframes starts on the keyframe before, and says where', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = planJob(
      input.facts,
      requestFor(options({ start: '3', end: '5' })),
      NO_CAPABILITIES,
    );
    expect(plan.start).toBe(2);
    expect(texts(describePlan(plan, input.facts).sections)[0]).toBe(s.startMoved('0:02'));
  });

  it('an exact repeat re-encodes once', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = planJob(
      input.facts,
      requestFor(options({ start: '3', end: '5', cut: 'exact' })),
      CODECS,
    );
    expect(plan.video.mode).toBe('encode');
    expect(progressLabel(plan)).toBe(s.reencoding);
    expect(texts(describePlan(plan, input.facts).sections)).toContain(s.reencoded);
    const stats = describePlan(plan, input.facts).sections[0];
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe(s.times(3));
  });
});

describe('a browser without WebCodecs (review)', () => {
  it('says a boomerang cannot be made here and that repeating still works', async () => {
    const input = await demux(bytesSource(await clip()));
    let error: unknown = null;
    try {
      planLoop(input.facts, options({ mode: 'boomerang', end: '2' }), NO_CAPABILITIES);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(s.boomerangNeedsCodecs);
    expect((error as ToolError).detail).toBe(s.repeatStillWorks);
    // And a fast repeat of the same file plans without any codec.
    expect(planLoop(input.facts, options({ end: '2' }), NO_CAPABILITIES).lossless).toBe(true);
  });
});
