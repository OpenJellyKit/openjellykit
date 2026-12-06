import { bytesSource } from '@/engines/media-container';
import {
  demux,
  NO_CAPABILITIES,
  planJob,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type SourceFacts,
} from '@/engines/video-transcode';
import { describe, expect, it } from 'vitest';
import { checkHasSound, describeFacts, MUTE_REQUEST, mutedName, progressLabel } from './logic';
import { s } from './strings';

const AVCC = new Uint8Array([
  1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce,
]);

async function clip(withSound: boolean): Promise<Uint8Array> {
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 64, height: 48, matrix: rotationMatrix(90) },
      config: { codec: 'avc1.42c01e', description: AVCC, codedWidth: 64, codedHeight: 48 },
      samples: Array.from({ length: 45 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 2, i % 15 === 0 ? 0x65 : 0x41, i]),
        key: i % 15 === 0,
        pts: i / 15,
        duration: 1 / 15,
      })),
    },
    ...(withSound
      ? {
          audio: {
            spec: { codec: 'aac' as const, sampleRate: 44100, channels: 1 },
            config: { codec: 'mp4a.40.2', description: new Uint8Array([0x12, 0x08]) },
            samples: Array.from({ length: 130 }, (_, i) => ({
              data: new Uint8Array([0x21, i]),
              key: true,
              pts: (i * 1024) / 44100,
              duration: 1024 / 44100,
            })),
          },
        }
      : {}),
  });
}

function facts(over: Partial<SourceFacts>): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 75,
    size: 1000,
    video: null,
    audio: null,
    ...over,
  };
}

describe('mute-video', () => {
  it('copies the picture untouched and drops the sound (no codecs needed)', async () => {
    const source = bytesSource(await clip(true));
    const input = await demux(source);
    const plan = planJob(input.facts, MUTE_REQUEST, NO_CAPABILITIES);
    expect(plan.lossless).toBe(true);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'asked' });
    const parts = await runPlan(source, input.facts, input, plan);
    const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
    const output = await demux(bytesSource(bytes));
    expect(output.facts.audio).toBeNull();
    expect(output.facts.video?.rotation).toBe(90); // the turn is carried over
    expect(output.video?.table.count).toBe(45);
    // Byte for byte: every picture sample is the same.
    for (let i = 0; i < 45; i += 1) {
      const a = await source.read(input.video!.table.offset[i]!, input.video!.table.size[i]!);
      const b = bytes.subarray(
        output.video!.table.offset[i]!,
        output.video!.table.offset[i]! + output.video!.table.size[i]!,
      );
      expect(Array.from(b)).toEqual(Array.from(a));
    }
    expect(output.facts.duration).toBeCloseTo(3, 2);
  });

  it('refuses a video that is already silent', async () => {
    const silent = await demux(bytesSource(await clip(false)));
    expect(() => checkHasSound(silent.facts)).toThrow(s.noSound);
    expect(() => checkHasSound(facts({ container: 'webm' }))).toThrow(s.noSound);
    // Containers known only by their signature may still have sound: no refusal.
    expect(() => checkHasSound(facts({ container: 'avi', demuxed: false }))).not.toThrow();
  });

  it('names the output after the input, with the container it became', () => {
    expect(mutedName('holiday.MOV', 'mp4')).toBe('holiday-muted.mp4');
    expect(mutedName('café ☕ clip.webm', 'webm')).toBe('café ☕ clip-muted.webm');
    expect(mutedName('no-extension', 'mp4')).toBe('no-extension-muted.mp4');
    expect(mutedName('.hidden', 'mp4')).toBe('.hidden-muted.mp4');
  });

  it('describes length and sound', () => {
    const audio = {
      codec: 'mp4a.40.2',
      family: 'aac' as const,
      sampleRate: 48000,
      channels: 2,
      bitRate: null,
    };
    expect(describeFacts(facts({ audio }))).toBe('1:15, with sound');
    expect(describeFacts(facts({}))).toBe('1:15, no sound');
    expect(describeFacts(facts({ container: 'avi' }))).toBe('1:15');
    expect(describeFacts(facts({ duration: null }))).toBeUndefined();
  });

  it('labels progress by what really happens', async () => {
    const input = await demux(bytesSource(await clip(true)));
    expect(progressLabel(planJob(input.facts, MUTE_REQUEST, NO_CAPABILITIES))).toBe(s.copying);
  });
});
