import { afterEach, describe, expect, it, vi } from 'vitest';
import { bytesSource, readMediaContainer } from '@/engines/media-container';
import { isAbortError, isToolError } from '@/lib/errors';
import { encodeVideoFile, waitForQueue } from './encode';
import {
  soundFrameSamples,
  capabilitiesFromAnswers,
  renderProbeCandidates,
  LOOP_JOIN_SECONDS,
  MAX_SECONDS,
  NO_RENDER_CAPABILITIES,
  audioBitrate,
  containerOfType,
  decideOutput,
  estimateBytes,
  evenSize,
  fileTypeOf,
  fitSoundtrack,
  frameCount,
  frameDuration,
  frameTimestamp,
  isKeyframe,
  keyframeInterval,
  prepareSound,
  refusalError,
  setWebmDuration,
  shapeRender,
  soundPieces,
  toTwoChannels,
  videoBitrate,
  type Decision,
  type RenderCapabilities,
} from './index';

const caps = (over: Partial<RenderCapabilities> = {}): RenderCapabilities => ({
  ...NO_RENDER_CAPABILITIES,
  ...over,
  recorder: over.recorder ?? { withSound: [], silent: [] },
});

const AVC = { avc: 'avc1.640028' };
const VP9 = { vp9: 'vp09.00.40.08' };
const VP8 = { vp8: 'vp8' };
const AAC = { aac: { codec: 'mp4a.40.2', sampleRate: 48000 } };
const OPUS = { opus: { codec: 'opus', sampleRate: 48000 } };
const RECORD_WEBM = {
  withSound: ['video/webm;codecs=vp9,opus', 'video/webm'],
  silent: ['video/webm;codecs=vp9', 'video/webm'],
};
const RECORD_MP4 = {
  withSound: ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'],
  silent: ['video/mp4;codecs=avc1', 'video/mp4'],
};

/** Browsers as they report themselves. */
const BROWSERS = {
  chromeDesktop: caps({
    video: { ...AVC, ...VP9, ...VP8 },
    audio: { ...AAC, ...OPUS },
    recorder: RECORD_WEBM,
  }),
  chromiumLinux: caps({ video: { ...AVC, ...VP9, ...VP8 }, audio: OPUS, recorder: RECORD_WEBM }),
  safariNoAudioEncoder: caps({ video: AVC, audio: {}, recorder: RECORD_MP4 }),
  firefoxNoVp9: caps({ video: { ...AVC, ...VP8 }, audio: OPUS, recorder: RECORD_WEBM }),
  noWebCodecs: caps({ recorder: RECORD_WEBM }),
  oldSafari: caps({ recorder: RECORD_MP4 }),
  webkitLinux: caps(),
  recorderSilentOnly: caps({ recorder: { withSound: [], silent: ['video/webm'] } }),
};

const encode = (d: Decision) => (d.kind === 'encode' ? d : null);

describe('decideOutput', () => {
  it('writes H.264 with AAC into MP4 where both encoders exist', () => {
    expect(decideOutput({ container: 'mp4', sound: true }, BROWSERS.chromeDesktop)).toEqual({
      kind: 'encode',
      container: 'mp4',
      video: 'avc',
      audio: 'aac',
      notes: [],
    });
  });

  it('writes VP9 with Opus into WebM', () => {
    expect(decideOutput({ container: 'webm', sound: true }, BROWSERS.chromeDesktop)).toEqual({
      kind: 'encode',
      container: 'webm',
      video: 'vp9',
      audio: 'opus',
      notes: [],
    });
  });

  it('falls back to VP8, and says so, where VP9 is missing', () => {
    expect(decideOutput({ container: 'webm', sound: false }, BROWSERS.firefoxNoVp9)).toEqual({
      kind: 'encode',
      container: 'webm',
      video: 'vp8',
      audio: null,
      notes: ['vp8'],
    });
  });

  it('makes a silent MP4 without asking about sound', () => {
    expect(
      encode(decideOutput({ container: 'mp4', sound: false }, BROWSERS.chromiumLinux)),
    ).toMatchObject({ container: 'mp4', video: 'avc', audio: null, notes: [] });
  });

  it('offers WebM with Opus where MP4 sound (AAC) cannot be encoded, and never drops it unasked', () => {
    expect(decideOutput({ container: 'mp4', sound: true }, BROWSERS.chromiumLinux)).toEqual({
      kind: 'refuse',
      reason: 'no-sound',
      offer: 'webm',
    });
  });

  it('makes MP4 without sound only when the person agrees', () => {
    expect(
      decideOutput({ container: 'mp4', sound: true, allowSilent: true }, BROWSERS.chromiumLinux),
    ).toEqual({
      kind: 'encode',
      container: 'mp4',
      video: 'avc',
      audio: null,
      notes: ['sound-dropped'],
    });
  });

  it('switches to WebM where there is no H.264 encoder', () => {
    const noAvc = caps({ video: { ...VP9 }, audio: { ...OPUS } });
    expect(decideOutput({ container: 'mp4', sound: true }, noAvc)).toEqual({
      kind: 'encode',
      container: 'webm',
      video: 'vp9',
      audio: 'opus',
      notes: ['container-changed'],
    });
    expect(decideOutput({ container: 'mp4', sound: false }, noAvc)).toMatchObject({
      container: 'webm',
      notes: ['container-changed'],
    });
  });

  it('switches to MP4 where there is no VP8 or VP9 encoder', () => {
    expect(
      decideOutput({ container: 'webm', sound: false }, BROWSERS.safariNoAudioEncoder),
    ).toEqual({
      kind: 'encode',
      container: 'mp4',
      video: 'avc',
      audio: null,
      notes: ['container-changed'],
    });
  });

  it('records in real time for sound that WebCodecs cannot encode in either container', () => {
    expect(decideOutput({ container: 'mp4', sound: true }, BROWSERS.safariNoAudioEncoder)).toEqual({
      kind: 'record',
      container: 'mp4',
      mimeType: 'video/mp4;codecs=avc1,mp4a.40.2',
      sound: true,
      missing: 'sound',
      notes: ['real-time'],
    });
  });

  it('prefers a silent encode to a real-time recording only when silence was agreed', () => {
    expect(
      decideOutput(
        { container: 'mp4', sound: true, allowSilent: true },
        BROWSERS.safariNoAudioEncoder,
      ),
    ).toMatchObject({ kind: 'encode', audio: null, notes: ['sound-dropped'] });
  });

  it('refuses sound with nothing to offer when nothing can encode it', () => {
    const noSound = caps({ video: AVC });
    expect(decideOutput({ container: 'mp4', sound: true }, noSound)).toEqual({
      kind: 'refuse',
      reason: 'no-sound',
      offer: null,
    });
    expect(decideOutput({ container: 'webm', sound: true }, noSound)).toEqual({
      kind: 'refuse',
      reason: 'no-sound',
      offer: null,
    });
  });

  it('records the canvas where there is no WebCodecs encoder, in the asked container if it can', () => {
    expect(decideOutput({ container: 'webm', sound: true }, BROWSERS.noWebCodecs)).toEqual({
      kind: 'record',
      container: 'webm',
      mimeType: 'video/webm;codecs=vp9,opus',
      sound: true,
      missing: 'video',
      notes: ['real-time'],
    });
    expect(decideOutput({ container: 'webm', sound: false }, BROWSERS.noWebCodecs)).toMatchObject({
      mimeType: 'video/webm;codecs=vp9',
      sound: false,
    });
  });

  it('records in the other container, with a note, when the recorder cannot write the asked one', () => {
    expect(decideOutput({ container: 'mp4', sound: true }, BROWSERS.noWebCodecs)).toEqual({
      kind: 'record',
      container: 'webm',
      mimeType: 'video/webm;codecs=vp9,opus',
      sound: true,
      missing: 'video',
      notes: ['container-changed', 'real-time'],
    });
    expect(decideOutput({ container: 'webm', sound: false }, BROWSERS.oldSafari)).toMatchObject({
      container: 'mp4',
      mimeType: 'video/mp4;codecs=avc1',
      notes: ['container-changed', 'real-time'],
    });
  });

  it('records silently only when agreed, where the recorder has no sound', () => {
    expect(decideOutput({ container: 'webm', sound: true }, BROWSERS.recorderSilentOnly)).toEqual({
      kind: 'refuse',
      reason: 'no-sound',
      offer: null,
    });
    expect(
      decideOutput(
        { container: 'webm', sound: true, allowSilent: true },
        BROWSERS.recorderSilentOnly,
      ),
    ).toEqual({
      kind: 'record',
      container: 'webm',
      mimeType: 'video/webm',
      sound: false,
      missing: 'video',
      notes: ['real-time', 'sound-dropped'],
    });
  });

  it('refuses outright where nothing can make a video (WebKit on Linux, very old browsers)', () => {
    for (const container of ['mp4', 'webm'] as const) {
      for (const sound of [true, false]) {
        expect(decideOutput({ container, sound }, BROWSERS.webkitLinux)).toEqual({
          kind: 'refuse',
          reason: 'no-encoder',
          offer: null,
        });
      }
    }
  });

  it('always gives an answer that keeps its promises, for every combination of capabilities', () => {
    const videos = [
      {},
      AVC,
      VP9,
      VP8,
      { ...AVC, ...VP9 },
      { ...AVC, ...VP8 },
      { ...AVC, ...VP9, ...VP8 },
    ];
    const audios = [{}, AAC, OPUS, { ...AAC, ...OPUS }];
    const recorders = [
      { withSound: [], silent: [] },
      RECORD_WEBM,
      RECORD_MP4,
      { withSound: [], silent: ['video/webm'] },
    ];
    for (const video of videos)
      for (const audio of audios)
        for (const recorder of recorders)
          for (const container of ['mp4', 'webm'] as const)
            for (const sound of [true, false])
              for (const allowSilent of [true, false]) {
                const c = caps({ video, audio, recorder });
                const d = decideOutput({ container, sound, allowSilent }, c);
                if (d.kind === 'encode') {
                  expect(c.video[d.video]).toBeDefined();
                  expect(d.video === 'avc').toBe(d.container === 'mp4');
                  if (d.audio) expect(c.audio[d.audio]).toBeDefined();
                  if (d.audio) expect(d.audio === 'aac').toBe(d.container === 'mp4');
                  if (sound && !d.audio) {
                    expect(allowSilent).toBe(true);
                    expect(d.notes).toContain('sound-dropped');
                  }
                  if (!sound) expect(d.audio).toBeNull();
                  expect(d.notes.includes('container-changed')).toBe(d.container !== container);
                } else if (d.kind === 'record') {
                  if (Object.keys(video).length > 0) {
                    expect(sound && !allowSilent && d.sound).toBe(true);
                  }
                  expect(containerOfType(d.mimeType)).toBe(d.container);
                  // Said before any work: whether it is the picture or the sound that cannot be
                  // encoded here.
                  expect(d.missing).toBe(Object.keys(video).length > 0 ? 'sound' : 'video');
                  expect(d.notes).toContain('real-time');
                  if (sound && !d.sound) expect(allowSilent).toBe(true);
                } else if (d.reason === 'no-encoder') {
                  expect(Object.keys(video)).toEqual([]);
                  expect(recorder.silent.length === 0 || sound).toBe(true);
                } else {
                  expect(sound).toBe(true);
                  if (d.offer) expect(d.offer).not.toBe(container);
                }
              }
  });
});

describe('refusalError', () => {
  it('names what still works', () => {
    const none = refusalError({ kind: 'refuse', reason: 'no-encoder', offer: null }, 'mp4');
    expect(none.message).toBe('This browser cannot make video files.');
    expect(none.detail).toMatch(/WebCodecs/);
    const offer = refusalError({ kind: 'refuse', reason: 'no-sound', offer: 'webm' }, 'mp4');
    expect(offer.message).toBe('This browser cannot encode sound for an MP4 file.');
    expect(offer.detail).toBe(
      'Choose WebM to keep the sound: this browser can make a WebM video with sound.',
    );
    const mp4 = refusalError({ kind: 'refuse', reason: 'no-sound', offer: 'mp4' }, 'webm');
    expect(mp4.message).toBe('This browser cannot encode sound for a WebM file.');
    expect(mp4.detail).toMatch(/^Choose MP4/);
    const nothing = refusalError({ kind: 'refuse', reason: 'no-sound', offer: null }, 'webm');
    expect(nothing.detail).toMatch(/no sound encoder for either format/);
  });
});

describe('frame timing', () => {
  it('counts whole frames, at least one', () => {
    expect(frameCount(10, 30)).toBe(300);
    expect(frameCount(1 / 3, 30)).toBe(10);
    expect(frameCount(0.001, 30)).toBe(1);
    expect(frameCount(2.5, 24)).toBe(60);
  });

  it('computes timestamps from the index, so an hour at 30 fps does not drift', () => {
    expect(frameTimestamp(0, 30)).toBe(0);
    expect(frameTimestamp(1, 30)).toBe(33_333);
    expect(frameTimestamp(2, 30)).toBe(66_667);
    expect(frameTimestamp(3, 30)).toBe(100_000);
    expect(frameTimestamp(108_000, 30)).toBe(3_600_000_000);
    let sum = 0;
    for (let i = 0; i < 108_000; i += 1) sum += frameDuration(i, 30);
    expect(sum).toBe(3_600_000_000);
  });

  it('handles fractional rates (NTSC)', () => {
    const rate = 30000 / 1001;
    expect(frameTimestamp(30000, rate)).toBe(1_001_000_000);
    expect(frameDuration(0, rate)).toBe(33_367);
  });

  it('puts a keyframe every two seconds', () => {
    expect(keyframeInterval(30)).toBe(60);
    expect(keyframeInterval(24)).toBe(48);
    expect(keyframeInterval(1)).toBe(2);
    expect(keyframeInterval(0.2)).toBe(1);
    expect([0, 59, 60, 61, 120].map((i) => isKeyframe(i, 30))).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
  });
});

describe('sizes, bit rates and estimates', () => {
  it('makes sides even and at least 16', () => {
    expect(evenSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(evenSize(1081, 721)).toEqual({ width: 1080, height: 720 });
    expect(evenSize(3, 9)).toEqual({ width: 16, height: 16 });
  });

  it('scales the bit rate with pixels and quality, counting frames past 30 at half', () => {
    expect(videoBitrate(1920, 1080, 30, 'standard')).toBe(Math.round(1920 * 1080 * 30 * 0.08));
    expect(videoBitrate(1920, 1080, 30, 'high')).toBe(2 * videoBitrate(1920, 1080, 30, 'standard'));
    expect(videoBitrate(1920, 1080, 60, 'standard')).toBe(Math.round(1920 * 1080 * 45 * 0.08));
    expect(videoBitrate(16, 16, 1, 'small')).toBe(250_000);
    expect(videoBitrate(3840, 3840, 60, 'high')).toBe(25_000_000);
  });

  it('gives 96 kb/s a channel of sound, two at most', () => {
    expect(audioBitrate(1)).toBe(96_000);
    expect(audioBitrate(2)).toBe(192_000);
    expect(audioBitrate(6)).toBe(192_000);
    expect(audioBitrate(0)).toBe(96_000);
  });

  it('estimates from bit rates and length, with container overhead', () => {
    expect(estimateBytes({ seconds: 10, videoBitrate: 800_000, audioBitrate: 0 })).toBe(
      Math.ceil(1_000_000 * 1.02 + 4096),
    );
    expect(estimateBytes({ seconds: 0, videoBitrate: 800_000, audioBitrate: 96_000 })).toBe(4096);
  });

  it('shapes a render: even sides with a note, whole frames, a length cap in words', () => {
    expect(shapeRender({ width: 1280, height: 720, frameRate: 30, seconds: 2 })).toEqual({
      width: 1280,
      height: 720,
      frameRate: 30,
      seconds: 2,
      frames: 60,
      notes: [],
    });
    expect(shapeRender({ width: 641, height: 480, frameRate: 25, seconds: 1.01 })).toMatchObject({
      width: 640,
      frames: 25,
      seconds: 1,
      notes: ['size-rounded'],
    });
    let error: unknown = null;
    try {
      shapeRender({ width: 640, height: 480, frameRate: 30, seconds: 601 }, 600);
    } catch (caught) {
      error = caught;
    }
    expect(isToolError(error) && error.message).toBe(
      'A video can be at most 10 minutes long here.',
    );
    expect(() =>
      shapeRender({ width: 640, height: 480, frameRate: 30, seconds: MAX_SECONDS + 1 }),
    ).toThrow('at most 30 minutes');
    expect(() => shapeRender({ width: 8, height: 480, frameRate: 30, seconds: 1 })).toThrow(
      RangeError,
    );
    expect(() => shapeRender({ width: 640, height: 480, frameRate: 0, seconds: 1 })).toThrow(
      RangeError,
    );
    expect(() => shapeRender({ width: 640, height: 480, frameRate: 30, seconds: 0 })).toThrow(
      RangeError,
    );
    expect(() => shapeRender({ width: 640, height: 480, frameRate: 30, seconds: NaN })).toThrow(
      RangeError,
    );
  });

  it('names containers and their types', () => {
    expect(fileTypeOf('mp4')).toEqual({ extension: 'mp4', mimeType: 'video/mp4' });
    expect(fileTypeOf('webm')).toEqual({ extension: 'webm', mimeType: 'video/webm' });
    expect(containerOfType('video/webm;codecs=vp8,opus')).toBe('webm');
    expect(containerOfType('VIDEO/MP4; codecs=avc1')).toBe('mp4');
    expect(containerOfType('audio/ogg')).toBeNull();
  });
});

const tone = (seconds: number, rate = 1000, channels = 1) => ({
  sampleRate: rate,
  channels: Array.from({ length: channels }, (_, c) =>
    Float32Array.from(
      { length: Math.round(seconds * rate) },
      (_, i) => (c + 1) * 0.1 + (i % 10) / 100,
    ),
  ),
});

describe('fitSoundtrack', () => {
  it('cuts a longer sound to the exact length and fades out its end', () => {
    const fitted = fitSoundtrack(tone(10), 4, { mode: 'once', fadeOut: 1 });
    const channel = fitted.channels[0] as Float32Array;
    expect(channel.length).toBe(4000);
    expect(channel[0]).toBeCloseTo(0.1, 6);
    expect(channel[2999]).toBeCloseTo(0.1 + 0.09, 6);
    expect(Math.abs(channel[3999] as number)).toBeLessThan(0.01);
    expect(channel[3500] as number).toBeLessThan(0.15);
  });

  it('plays a shorter sound once, then silence, without a fade', () => {
    const fitted = fitSoundtrack(tone(2), 5, { mode: 'once', fadeOut: 2 });
    const channel = fitted.channels[0] as Float32Array;
    expect(channel.length).toBe(5000);
    expect(channel[1999]).toBeCloseTo(0.19, 6);
    expect(channel[2000]).toBe(0);
    expect(channel[4999]).toBe(0);
  });

  it('loops a shorter sound to the length, with soft joins and a faded end', () => {
    const fitted = fitSoundtrack(tone(2, 1000, 2), 5, { mode: 'loop', fadeOut: 0.5 });
    const [left, right] = fitted.channels as [Float32Array, Float32Array];
    expect(left.length).toBe(5000);
    expect(right.length).toBe(5000);
    // The very start is not faded in; the join at 2 s is.
    expect(left[0]).toBeCloseTo(0.1, 6);
    expect(Math.abs(left[2000] as number)).toBeLessThan(0.01);
    expect(left[2500]).toBeCloseTo(0.1, 6);
    expect(right[2500]).toBeCloseTo(0.2, 6);
    expect(Math.abs(left[4999] as number)).toBeLessThan(0.01);
    expect(LOOP_JOIN_SECONDS).toBeGreaterThan(0);
  });

  it('loops nothing when the sound already covers the length', () => {
    const fitted = fitSoundtrack(tone(3), 3, { mode: 'loop', fadeOut: 1 });
    expect(fitted.channels[0]?.[2000]).toBeCloseTo(0.1, 6);
    expect(fitted.channels[0]?.[2999]).toBeCloseTo(0.19, 6);
  });

  it('copes with empty sound and zero length', () => {
    expect(
      fitSoundtrack({ sampleRate: 1000, channels: [new Float32Array(0)] }, 2, {
        mode: 'loop',
        fadeOut: 1,
      }).channels[0]?.length,
    ).toBe(2000);
    expect(fitSoundtrack(tone(1), 0, { mode: 'once', fadeOut: 1 }).channels[0]?.length).toBe(0);
  });

  it('leaves its input alone', () => {
    const input = tone(1);
    const before = input.channels[0]?.slice();
    fitSoundtrack(input, 3, { mode: 'loop', fadeOut: 1 });
    expect(input.channels[0]).toEqual(before);
  });
});

describe('channels and pieces', () => {
  it('keeps mono and stereo, mixes 5.1 down to stereo without clipping', () => {
    const mono = tone(0.01);
    expect(toTwoChannels(mono)).toBe(mono);
    const full = {
      sampleRate: 1000,
      channels: Array.from({ length: 6 }, () => new Float32Array(4).fill(1)),
    };
    const mixed = toTwoChannels(full);
    expect(mixed.channels).toHaveLength(2);
    expect(mixed.channels[0]?.[0]).toBeCloseTo(1, 6);
    const centreOnly = {
      sampleRate: 1000,
      channels: [0, 0, 1, 0].map((v) => new Float32Array(2).fill(v)),
    };
    const centre = toTwoChannels(centreOnly);
    expect(centre.channels[0]?.[0]).toBeCloseTo(Math.SQRT1_2 / (1 + Math.SQRT1_2), 6);
    expect(centre.channels[1]?.[0]).toBeCloseTo(centre.channels[0]?.[0] as number, 6);
  });

  it('resamples for the encoder', () => {
    const prepared = prepareSound(tone(1, 24000), 48000);
    expect(prepared.sampleRate).toBe(48000);
    expect(prepared.channels[0]?.length).toBe(48000);
    const same = tone(1, 48000);
    expect(prepareSound(same, 48000)).toBe(same);
  });

  it('hands the sound over in pieces that cover it exactly', () => {
    const pieces = [...soundPieces(tone(1.005, 1000, 2), 100)];
    expect(pieces).toHaveLength(11);
    expect(pieces[10]?.offset).toBe(1000);
    expect(pieces[10]?.planes[1]?.length).toBe(5);
    expect(pieces.reduce((n, p) => n + (p.planes[0]?.length ?? 0), 0)).toBe(1005);
  });
});

/* A WebM as a recorder writes it: EBML header, a Segment of unknown size, Info with no
   Duration, Tracks, and a Cluster of unknown size. */
const id = (value: number) => {
  const out: number[] = [];
  for (let v = value; v > 0; v = Math.floor(v / 256)) out.unshift(v % 256);
  return out;
};
const size = (value: number) => {
  for (let length = 1; length <= 8; length += 1) {
    if (value < 2 ** (7 * length) - 1) {
      const out = new Array<number>(length).fill(0);
      let rest = value;
      for (let i = length - 1; i >= 0; i -= 1) {
        out[i] = rest % 256;
        rest = Math.floor(rest / 256);
      }
      out[0] = (out[0] as number) | (0x80 >> (length - 1));
      return out;
    }
  }
  throw new RangeError('size');
};
const el = (elementId: number, payload: number[]) => [
  ...id(elementId),
  ...size(payload.length),
  ...payload,
];
const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

function recorderWebm(
  options: { duration?: number[]; segmentSize?: 'unknown' | 'known'; seekHead?: boolean } = {},
) {
  const header = el(0x1a45dfa3, [
    ...el(0x4282, ascii('webm')),
    ...el(0x4287, [4]),
    ...el(0x4285, [2]),
  ]);
  const info = el(0x1549a966, [
    ...el(0x2ad7b1, [0x0f, 0x42, 0x40]),
    ...el(0x4d80, ascii('rec')),
    ...(options.duration ? el(0x4489, options.duration) : []),
  ]);
  const video = el(0xae, [
    ...el(0xd7, [1]),
    ...el(0x83, [1]),
    ...el(0x86, ascii('V_VP8')),
    ...el(0xe0, [...el(0xb0, [0x01, 0x40]), ...el(0xba, [0xf0])]),
  ]);
  const tracks = el(0x1654ae6b, video);
  const cluster = [
    ...id(0x1f43b675),
    ...unknownSize,
    ...el(0xe7, [0]),
    ...el(0xa3, [0x81, 0, 0, 0x80, 1, 2, 3]),
  ];
  const seek = options.seekHead
    ? el(0x114d9b74, el(0x4dbb, [...el(0x53ab, id(0x1549a966)), ...el(0x53ac, [0])]))
    : [];
  const body = [...seek, ...info, ...tracks, ...cluster];
  const segment =
    options.segmentSize === 'known'
      ? [...id(0x18538067), 0x01, 0, 0, 0, 0, 0, body.length >> 8, body.length & 0xff, ...body]
      : [...id(0x18538067), ...unknownSize, ...body];
  return new Uint8Array([...header, ...segment]);
}

describe('setWebmDuration', () => {
  it('adds a Duration a player reads, leaving everything after it intact', async () => {
    const input = recorderWebm();
    const before = await readMediaContainer(bytesSource(input));
    expect(before.durationSeconds).toBeNull();
    const fixed = setWebmDuration(input, 12.5);
    expect(fixed).not.toBeNull();
    const after = await readMediaContainer(bytesSource(fixed as Uint8Array));
    expect(after.durationSeconds).toBeCloseTo(12.5, 6);
    expect((fixed as Uint8Array).length).toBe(input.length + 11);
    expect(Array.from((fixed as Uint8Array).slice(-30))).toEqual(Array.from(input.slice(-30)));
  });

  it('overwrites an existing Duration in place, as a 64-bit or 32-bit float', async () => {
    const eight = recorderWebm({ duration: [0, 0, 0, 0, 0, 0, 0, 0] });
    const fixed8 = setWebmDuration(eight, 3) as Uint8Array;
    expect(fixed8.length).toBe(eight.length);
    expect((await readMediaContainer(bytesSource(fixed8))).durationSeconds).toBeCloseTo(3, 6);
    const four = recorderWebm({ duration: [0, 0, 0, 0] });
    const fixed4 = setWebmDuration(four, 7.25) as Uint8Array;
    expect((await readMediaContainer(bytesSource(fixed4))).durationSeconds).toBeCloseTo(7.25, 3);
    expect(Array.from(four)).toEqual(Array.from(recorderWebm({ duration: [0, 0, 0, 0] })));
  });

  it('grows a known Segment size by what it adds', async () => {
    const input = recorderWebm({ segmentSize: 'known' });
    const fixed = setWebmDuration(input, 2) as Uint8Array;
    expect(fixed).not.toBeNull();
    expect((await readMediaContainer(bytesSource(fixed))).durationSeconds).toBeCloseTo(2, 6);
  });

  it('refuses what it cannot change safely, and what is not a WebM', () => {
    expect(setWebmDuration(recorderWebm({ seekHead: true }), 2)).toBeNull();
    expect(setWebmDuration(new Uint8Array([0, 0, 0, 0]), 2)).toBeNull();
    expect(setWebmDuration(new Uint8Array(0), 2)).toBeNull();
    expect(setWebmDuration(recorderWebm(), 0)).toBeNull();
    expect(setWebmDuration(recorderWebm(), Number.POSITIVE_INFINITY)).toBeNull();
    expect(setWebmDuration(recorderWebm().slice(0, 40), 2)).toBeNull();
  });
});

describe('asking the browser', () => {
  const candidates = renderProbeCandidates({
    width: 1280,
    height: 720,
    frameRate: 30,
    channels: 2,
  });
  const none = {
    video: candidates.video.map(() => false),
    audio: candidates.audio.map(() => false),
    canvasRecorder: false,
    audioStream: false,
    recorder: {
      silent: candidates.recorder.silent.map(() => false),
      withSound: candidates.recorder.withSound.map(() => false),
    },
  };

  it('asks for H.264 in the Baseline profile first, then Main and High, then VP9 and VP8', () => {
    expect(candidates.video.map(({ config }) => config.codec)).toEqual([
      'avc1.42001f',
      'avc1.4d001f',
      'avc1.64001f',
      expect.stringMatching(/^vp09\./),
      'vp8',
    ]);
    expect(candidates.video[0]?.config).toMatchObject({
      width: 1280,
      height: 720,
      framerate: 30,
      bitrateMode: 'variable',
      latencyMode: 'quality',
      avc: { format: 'avc' },
    });
    expect(candidates.audio.map(({ family }) => family)).toEqual(['aac', 'aac', 'opus']);
    expect(
      renderProbeCandidates({ width: 64, height: 64, frameRate: 30, channels: 0 }).audio,
    ).toEqual([]);
  });

  it('turns no answers into no capabilities, and takes the first accepted of each family', () => {
    expect(capabilitiesFromAnswers(candidates, none)).toEqual(NO_RENDER_CAPABILITIES);
    const caps = capabilitiesFromAnswers(candidates, {
      ...none,
      video: [false, true, true, false, true],
      audio: [false, true, true],
    });
    expect(caps.video).toEqual({ avc: 'avc1.4d001f', vp8: 'vp8' });
    expect(caps.audio).toEqual({
      aac: { codec: 'mp4a.40.2', sampleRate: 44_100 },
      opus: { codec: 'opus', sampleRate: 48_000 },
    });
  });

  it('records only with a canvas recorder, and with sound only with an audio stream', () => {
    const allTypes = {
      silent: candidates.recorder.silent.map(() => true),
      withSound: candidates.recorder.withSound.map(() => true),
    };
    expect(capabilitiesFromAnswers(candidates, { ...none, recorder: allTypes }).recorder).toEqual({
      silent: [],
      withSound: [],
    });
    const noStream = capabilitiesFromAnswers(candidates, {
      ...none,
      canvasRecorder: true,
      recorder: allTypes,
    });
    expect(noStream.recorder.silent).toEqual(candidates.recorder.silent);
    expect(noStream.recorder.withSound).toEqual([]);
    const both = capabilitiesFromAnswers(candidates, {
      ...none,
      canvasRecorder: true,
      audioStream: true,
      recorder: allTypes,
    });
    expect(both.recorder.withSound).toEqual(candidates.recorder.withSound);
  });
});

describe('sound packet times', () => {
  it('come from the codec frame, not from what a browser reports', () => {
    expect(soundFrameSamples('aac', 48_000)).toBe(1024);
    expect(soundFrameSamples('aac', 44_100)).toBe(1024);
    expect(soundFrameSamples('opus', 48_000)).toBe(960);
  });
});

describe('event-driven dequeue backpressure in video-render', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('wakes immediately on dequeue and rejects immediately on abort or failure', async () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    const addSpy = vi.spyOn(target, 'addEventListener');
    const encoder = Object.assign(target, { state: 'configured', encodeQueueSize: 4 });

    let woke = false;
    const waiting = waitForQueue(encoder, 4, () => null, undefined, 10_000).then(() => {
      woke = true;
    });
    await Promise.resolve();
    expect(woke).toBe(false);
    expect(addSpy).toHaveBeenCalledWith('dequeue', expect.any(Function), { once: true });

    encoder.encodeQueueSize = 3;
    encoder.dispatchEvent(new Event('dequeue'));
    await waiting;
    expect(woke).toBe(true);

    const abort = new AbortController();
    encoder.encodeQueueSize = 4;
    const aborted = waitForQueue(encoder, 4, () => null, abort.signal, 10_000);
    abort.abort(new DOMException('cancelled', 'AbortError'));
    await expect(aborted).rejects.toSatisfy(isAbortError);

    const err = new Error('encode failed');
    await expect(waitForQueue(encoder, 4, () => err)).rejects.toBe(err);
  });

  it('drives encodeVideoFile backpressure via dequeue events and aborts immediately when full', async () => {
    vi.useFakeTimers();
    const canvases: Array<{ width: number; height: number }> = [];
    vi.stubGlobal('document', {
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({ save: () => undefined, restore: () => undefined }),
        };
        canvases.push(canvas);
        return canvas;
      },
    });
    vi.stubGlobal(
      'VideoFrame',
      class {
        constructor(
          _source: unknown,
          readonly init: { timestamp: number; duration: number },
        ) {}
        close() {}
      },
    );

    const pendingDrains: Array<() => void> = [];
    let closedCount = 0;
    const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xda, 0x02, 0x80, 0xbf, 0xe5, 0x84];
    const PPS = [0x68, 0xce, 0x3c, 0x80];
    const AVC_DESC = new Uint8Array([
      1,
      0x42,
      0xc0,
      0x1e,
      0xff,
      0xe1,
      0,
      SPS.length,
      ...SPS,
      1,
      0,
      PPS.length,
      ...PPS,
    ]);

    class EventDrivenVideoEncoder extends EventTarget {
      state = 'unconfigured';
      encodeQueueSize = 0;
      private emitted = 0;
      constructor(
        private readonly init: {
          output: (chunk: unknown, meta: unknown) => void;
          error: (error: Error) => void;
        },
      ) {
        super();
      }
      configure() {
        this.state = 'configured';
      }
      encode(
        frame: { init: { timestamp: number; duration: number } },
        opts: { keyFrame?: boolean } = {},
      ) {
        this.encodeQueueSize += 1;
        pendingDrains.push(() => {
          this.encodeQueueSize -= 1;
          this.dispatchEvent(new Event('dequeue'));
          if (this.state !== 'configured') return;
          const idx = this.emitted;
          this.emitted += 1;
          const bytes = new Uint8Array([0, 0, 0, 4, opts.keyFrame ? 0x65 : 0x41, idx, 0, 0x80]);
          this.init.output(
            {
              type: opts.keyFrame ? 'key' : 'delta',
              timestamp: frame.init.timestamp,
              duration: frame.init.duration,
              byteLength: bytes.length,
              copyTo: (target: Uint8Array) => target.set(bytes),
            },
            idx === 0
              ? {
                  decoderConfig: {
                    codec: 'avc1.42001f',
                    description: AVC_DESC,
                    codedWidth: 64,
                    codedHeight: 64,
                  },
                }
              : {},
          );
        });
      }
      async flush() {
        while (pendingDrains.length > 0) pendingDrains.shift()?.();
      }
      close() {
        this.state = 'closed';
        closedCount += 1;
      }
    }

    vi.stubGlobal('VideoEncoder', EventDrivenVideoEncoder);

    let drawn = 0;
    const job = encodeVideoFile({
      container: 'mp4',
      video: 'avc',
      codecString: 'avc1.42001f',
      width: 64,
      height: 64,
      frameRate: 30,
      frames: 6,
      bitrate: 500_000,
      audio: null,
      draw: () => {
        drawn += 1;
      },
      maxBytes: 10 * 1024 * 1024,
    });

    // Wait until MAX_QUEUE (3) frames are queued and backpressure pauses the draw loop.
    await vi.waitFor(() => expect(drawn).toBe(3));
    expect(pendingDrains).toHaveLength(3);

    // Draining frames fires 'dequeue' and immediately resumes encoding with zero timer delay.
    while (pendingDrains.length > 0 || drawn < 6) {
      pendingDrains.shift()?.();
      await Promise.resolve();
      await Promise.resolve();
    }
    const pieces = await job;
    expect(drawn).toBe(6);
    expect(pieces.length).toBeGreaterThan(0);
    expect(closedCount).toBe(1);
    expect(canvases[0]).toMatchObject({ width: 0, height: 0 });

    // Aborting while the queue is full rejects immediately and cleans up encoder + canvas.
    pendingDrains.length = 0;
    const abort = new AbortController();
    let abortedDrawn = 0;
    const cancelled = encodeVideoFile({
      container: 'mp4',
      video: 'avc',
      codecString: 'avc1.42001f',
      width: 64,
      height: 64,
      frameRate: 30,
      frames: 10,
      bitrate: 500_000,
      audio: null,
      signal: abort.signal,
      draw: () => {
        abortedDrawn += 1;
      },
      maxBytes: 10 * 1024 * 1024,
    });
    await vi.waitFor(() => expect(abortedDrawn).toBe(3));
    abort.abort(new DOMException('cancelled', 'AbortError'));
    await expect(cancelled).rejects.toSatisfy(isAbortError);
    expect(closedCount).toBe(2);
    expect(canvases[1]).toMatchObject({ width: 0, height: 0 });
  });
});
