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
  type Plan,
} from '@/engines/video-transcode';
import { describe, expect, it } from 'vitest';
import {
  clampPlayhead,
  clipName,
  describePlan,
  frameStep,
  progressLabel,
  requestFor,
  timeText,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const AVCC = new Uint8Array([
  1, 0x4d, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x4d, 0, 0x1f, 1, 0, 2, 0x68, 0xee,
]);

/** 10 s at 25 fps, a keyframe every 2 s, with AAC sound. */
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

const options = (over: Partial<Options>): Options => ({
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

async function cut(over: Partial<Options>) {
  const source = bytesSource(await clip());
  const input = await demux(source);
  const plan = planJob(input.facts, requestFor(options(over)), NO_CAPABILITIES);
  const parts = await runPlan(source, input.facts, input, plan);
  const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
  return { input, plan, output: await demux(bytesSource(bytes)) };
}

describe('trim-video', () => {
  it('fast cut: starts at the keyframe before the start, ends where asked, lossless', async () => {
    const { plan, output } = await cut({ start: '3.3', end: '0:07.5' });
    expect(plan).toMatchObject({ start: 2, end: 7.5, requestedStart: 3.3, lossless: true });
    expect(output.facts.duration).toBeCloseTo(5.5, 2);
    expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([
      0, 2, 4,
    ]);
    // 2 s .. 7.5 s at 25 fps: frames 50 to 187.
    expect(output.video?.table.count).toBe(138);
    expect(presentationTime(output.audio!.table, 0)).toBeLessThanOrEqual(0); // preroll hidden
  });

  it('fast cut on a keyframe starts exactly there', async () => {
    const { plan, output } = await cut({ start: '4', end: '6' });
    expect(plan.start).toBe(4);
    expect(plan.notes).toContain('start-on-keyframe');
    expect(output.video?.table.count).toBe(50);
  });

  it('exact cut between keyframes re-encodes the picture and copies the sound', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = planJob(
      input.facts,
      requestFor(options({ start: '3.3', end: '7.5', cut: 'exact' })),
      CODECS,
    );
    expect(plan).toMatchObject({ start: 3.3, lossless: false });
    expect(plan.audio.mode).toBe('copy');
    expect(progressLabel(plan)).toBe(s.reencoding);
    const text = describePlan(plan)
      .sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []))
      .join(' ');
    expect(text).toContain(s.reencoded);
    expect(text).toContain(s.soundCopied);
    // Without WebCodecs the engine says what still works.
    expect(() =>
      planJob(input.facts, requestFor(options({ start: '3.3', cut: 'exact' })), NO_CAPABILITIES),
    ).toThrow('This browser cannot re-encode video.');
  });

  it('says the picture is copied when only the sound is re-encoded (PCM sound in a MOV)', async () => {
    const input = await demux(bytesSource(await clip()));
    const facts = {
      ...input.facts,
      audio: { ...input.facts.audio!, codec: 'sowt', family: 'other' as const },
    };
    const plan = planJob(facts, requestFor(options({ start: '4', end: '6' })), CODECS);
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio.mode).toBe('encode');
    expect(progressLabel(plan)).toBe(s.copying);
    const text = describePlan(plan)
      .sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []))
      .join(' ');
    expect(text).not.toContain(s.reencoded);
    expect(text).toContain(s.pictureCopied);
    expect(text).toContain(s.soundReencoded);
  });

  it('reads times in the forms people type, and names the bad ones', () => {
    expect(requestFor(options({ start: '1:02:03.5', end: '' }))).toMatchObject({
      start: 3723.5,
      end: null,
    });
    expect(requestFor(options({ start: '  ', end: '90' }))).toMatchObject({ start: 0, end: 90 });
    expect(requestFor(options({ start: '0,5' }))).toMatchObject({ start: 0.5 });
    expect(() => requestFor(options({ start: 'one minute' }))).toThrow('one minute');
    expect(() => requestFor(options({ end: '1:75' }))).toThrow('1:75');
  });

  it('refuses an empty or inverted range in plain words', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan = (o: Partial<Options>) =>
      planJob(input.facts, requestFor(options(o)), NO_CAPABILITIES);
    expect(() => plan({ start: '5', end: '5' })).toThrow(
      'The end of the clip must come after its start.',
    );
    expect(() => plan({ start: '8', end: '2' })).toThrow(
      'The end of the clip must come after its start.',
    );
    // The file lasts 10.005 s (its sound runs a little past the picture).
    expect(() => plan({ start: '10.01' })).toThrow('The start time is past the end of the video.');
    expect(plan({ start: '0', end: '999' }).end).toBeCloseTo(10, 1);
  });

  it('shows where a fast cut really starts', async () => {
    const input = await demux(bytesSource(await clip()));
    const plan: Plan = planJob(input.facts, requestFor(options({ start: '3.3' })), NO_CAPABILITIES);
    const readout = describePlan(plan);
    const stats = readout.sections[0];
    expect(stats?.kind).toBe('stats');
    if (stats?.kind === 'stats') {
      expect(stats.stats.map((x) => x.value).slice(0, 3)).toEqual(['0:08.005', '0:02', '0:10.005']);
      expect(stats.stats[1]?.hint).toBe(s.movedBack('1.3'));
    }
    const notes = readout.sections.flatMap((x) => (x.kind === 'note' ? [x.text] : []));
    expect(notes).toEqual([s.startMoved('0:02'), s.lossless]);
  });

  it('steps one frame of the video’s own rate', () => {
    expect(frameStep(24)).toBeCloseTo(1 / 24, 9);
    expect(frameStep(59.94)).toBeCloseTo(1 / 59.94, 9);
    expect(frameStep(null)).toBeCloseTo(1 / 30, 9);
    expect(frameStep(0)).toBeCloseTo(1 / 30, 9);
    expect(frameStep(Number.NaN)).toBeCloseTo(1 / 30, 9);
  });

  it('formats and clamps playhead times', () => {
    expect(timeText(12.5)).toBe('0:12.5');
    expect(timeText(3723)).toBe('1:02:03');
    expect(clampPlayhead(-3, 10)).toBe(0);
    expect(clampPlayhead(11, 10)).toBe(9.999);
    expect(clampPlayhead(1.23456, 10)).toBe(1.235);
    expect(clipName('beach.MOV', 'mp4')).toBe('beach-clip.mp4');
    expect(clipName('东京 2024.webm', 'webm')).toBe('东京 2024-clip.webm');
  });
});
