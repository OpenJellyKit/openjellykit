import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { LAME_BUILD, LameError, loadLame, type LameEncoder } from './mp3-engine';
import { DECODER_DELAY, LAME_ENCODER_DELAY, readMp3Stream } from './mp3-format';
import { lameSettings } from './mp3';

/*
 * The real encoder, the same file the site serves from /vendor/mp3/, run in
 * Node. A browser decoding the result is e2e/dependencies/mp3.check.ts.
 */
const WASM = path.resolve(
  import.meta.dirname,
  '../../../node_modules/wasm-media-encoders/wasm/mp3.wasm',
);
let lameModule: WebAssembly.Module;
beforeAll(() => {
  lameModule = new WebAssembly.Module(readFileSync(WASM));
});

/** A sine tone, one array per channel; each channel a different pitch. */
function tone(seconds: number, sampleRate: number, channels: number): Float32Array[] {
  return Array.from({ length: channels }, (_, channel) => {
    const samples = new Float32Array(Math.round(seconds * sampleRate));
    const pitch = 440 * (channel + 1);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = 0.5 * Math.sin((2 * Math.PI * pitch * index) / sampleRate);
    }
    return samples;
  });
}

async function encode(
  channels: Float32Array[],
  settings: Parameters<LameEncoder['start']>[0],
  block = 4096,
): Promise<Uint8Array> {
  const lame = await loadLame(lameModule);
  lame.start(settings);
  const length = channels[0]!.length;
  for (let start = 0; start < length; start += block) {
    lame.encode(channels.map((channel) => channel.subarray(start, start + block)));
  }
  return lame.finish();
}

describe('LAME, from /vendor/mp3/mp3.wasm', () => {
  it('is the build whose interface this code was written for', async () => {
    await expect(loadLame(lameModule)).resolves.toBeDefined();
    expect(LAME_BUILD).toBe('wasm-media-encoders-0.7.0');
  });

  it.each([
    [44100, 2, 128],
    [48000, 1, 96],
    [22050, 2, 64],
    [8000, 1, 16],
  ] as const)(
    'encodes %i Hz, %i channel(s) at %i kbps to the right length',
    async (rate, count, kbps) => {
      const audio = tone(1.5, rate, count);
      const mp3 = await encode(audio, {
        channels: count,
        inputSampleRate: rate,
        outputSampleRate: rate,
        bitrateKbps: kbps,
      });
      const stream = readMp3Stream(mp3)!;
      expect(stream.sampleRate).toBe(rate);
      expect(stream.channels).toBe(count);
      expect(stream.bitrates).toEqual([kbps]);
      expect(stream.tag).toMatchObject({
        kind: 'Info',
        frames: stream.frames,
        bytes: mp3.length,
        encoderDelay: LAME_ENCODER_DELAY,
        crcMatches: true,
        musicCrcMatches: true,
      });
      // What a gapless player plays: the frames less the delay and the padding.
      const played = stream.frameSamples - stream.tag!.encoderDelay - stream.tag!.padding;
      expect(played).toBe(audio[0]!.length);
      // And what one that does not trim plays is longer by less than two frames.
      expect(stream.frameSamples - audio[0]!.length).toBeLessThan(
        LAME_ENCODER_DELAY + DECODER_DELAY + 2 * (rate >= 32000 ? 1152 : 576),
      );
    },
  );

  it('writes a variable bitrate stream with an Xing tag when given a quality', async () => {
    const audio = tone(2, 44100, 2);
    const mp3 = await encode(audio, {
      channels: 2,
      inputSampleRate: 44100,
      outputSampleRate: 44100,
      quality: 2,
    });
    const stream = readMp3Stream(mp3)!;
    expect(stream.tag?.kind).toBe('Xing');
    expect(stream.bitrates.length).toBeGreaterThan(1);
    expect(stream.frameSamples - stream.tag!.encoderDelay - stream.tag!.padding).toBe(88200);
  });

  it('resamples when told to, and counts the samples at the new rate', async () => {
    const audio = tone(1, 96000, 2);
    const mp3 = await encode(audio, {
      channels: 2,
      inputSampleRate: 96000,
      outputSampleRate: 48000,
      bitrateKbps: 192,
    });
    const stream = readMp3Stream(mp3)!;
    expect(stream.sampleRate).toBe(48000);
    expect(stream.frameSamples - stream.tag!.encoderDelay - stream.tag!.padding).toBe(48000);
  });

  it('gives the same file whatever the block size', async () => {
    const audio = tone(0.5, 44100, 2);
    const settings = {
      channels: 2,
      inputSampleRate: 44100,
      outputSampleRate: 44100,
      bitrateKbps: 160,
    } as const;
    const small = await encode(audio, settings, 100);
    const large = await encode(audio, settings, 1 << 20);
    expect(small).toEqual(large);
  });

  it('clamps loud samples and silences ones that are not numbers', async () => {
    const wild = new Float32Array(44100).map((_, index) =>
      index % 3 === 0 ? Number.NaN : index % 3 === 1 ? 40 : -Infinity,
    );
    const mp3 = await encode([wild], {
      channels: 1,
      inputSampleRate: 44100,
      outputSampleRate: 44100,
      bitrateKbps: 128,
    });
    expect(readMp3Stream(mp3)?.tag?.musicCrcMatches).toBe(true);
  });

  it('writes a whole tagged stream from any rate the helper accepts, at any length', async () => {
    // Odd and extreme rates, and lengths around a frame: the tag must still fit
    // (padding 0 to 4095) and account for every sample after resampling.
    for (const rate of [1000, 7000, 12345, 50000, 176400, 768000]) {
      for (const length of [1, 1151, 1153]) {
        for (const mode of [{ bitrateKbps: 128 }, { quality: 0 }, { quality: 9 }]) {
          const channels = [new Float32Array(length).map((_, index) => Math.sin(index / 7) / 2)];
          const settings = lameSettings({ channels, sampleRate: rate, ...mode });
          const stream = readMp3Stream(await encode(channels, settings))!;
          expect(stream.sampleRate, `${rate} Hz`).toBe(settings.outputSampleRate);
          expect(stream.tag?.crcMatches, `${rate} Hz`).toBe(true);
          expect(
            stream.frameSamples - stream.tag!.encoderDelay - stream.tag!.padding,
            `${rate} Hz, ${length} samples`,
          ).toBe(Math.round((length * settings.outputSampleRate) / rate));
        }
      }
    }
  });

  it('can encode one stream after another', async () => {
    const lame = await loadLame(lameModule);
    for (const seconds of [0.2, 0.4]) {
      lame.start({ channels: 1, inputSampleRate: 32000, outputSampleRate: 32000, bitrateKbps: 64 });
      lame.encode(tone(seconds, 32000, 1));
      const stream = readMp3Stream(lame.finish())!;
      expect(stream.frameSamples - stream.tag!.encoderDelay - stream.tag!.padding).toBe(
        seconds * 32000,
      );
    }
  });

  it('refuses settings the encoder cannot use', async () => {
    const lame = await loadLame(lameModule);
    expect(() =>
      lame.start({ channels: 2, inputSampleRate: 44100, outputSampleRate: 44100, quality: -1 }),
    ).toThrow(LameError);
  });

  it('reports a binary that is not this build', async () => {
    const failure = await loadLame(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(LameError);
    expect((failure as LameError).kind).toBe('start');
  });
});
