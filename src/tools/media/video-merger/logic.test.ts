import { bytesSource } from '@/engines/media-container';
import {
  demux,
  NO_CONCAT_CAPABILITIES,
  planConcat,
  rotationMatrix,
  runConcat,
  spliceFacts,
  syntheticClip,
  writeVideoFile,
  type ConcatCapabilities,
  type ConcatClip,
  type RawSample,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  describeClip,
  describeJoin,
  modeOf,
  moveItem,
  obstacleText,
  outputName,
  progressLabel,
  requestFor,
  timeText,
  totalLength,
  whyEncode,
  wordRefusal,
} from './logic';
import meta from './meta';
import { fields, MAX_CLIPS, type Options } from './options';
import { s } from './strings';

const DEFAULTS: Options = { size: 'first', framing: 'fit', audio: 'keep', format: 'auto' };

const AVCC = [1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce];
const ASC = new Uint8Array([0x11, 0x90]);
const PRIMING = 2112;

type ClipOptions = {
  frames: number;
  width?: number;
  height?: number;
  rotation?: 0 | 90 | 180 | 270;
  audio?: boolean;
  channels?: number;
  avcc?: number[];
};

/** A 30 fps H.264 clip of fake pictures, with AAC sound if asked: enough for anything that copies. */
async function clipBytes(options: ClipOptions): Promise<Uint8Array> {
  const video: RawSample[] = Array.from({ length: options.frames }, (_, i) => ({
    data: new Uint8Array([0, 0, 0, 2, i % 30 === 0 ? 0x65 : 0x41, i & 0xff]),
    key: i % 30 === 0,
    pts: i / 30,
    duration: 1 / 30,
  }));
  const seconds = options.frames / 30;
  const packets = Math.ceil((seconds * 48000 + PRIMING) / 1024);
  const audio: RawSample[] = Array.from({ length: packets }, (_, i) => ({
    data: new Uint8Array([0x21, i & 0xff]),
    key: true,
    pts: (i * 1024) / 48000,
    duration: 1024 / 48000,
  }));
  const width = options.width ?? 640;
  const height = options.height ?? 360;
  const channels = options.channels ?? 2;
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width, height, matrix: rotationMatrix(options.rotation ?? 0) },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array(options.avcc ?? AVCC),
        codedWidth: width,
        codedHeight: height,
      },
      samples: video,
    },
    ...(options.audio
      ? {
          audio: {
            spec: { codec: 'aac' as const, sampleRate: 48000, channels },
            config: {
              codec: 'mp4a.40.2',
              description: ASC,
              sampleRate: 48000,
              numberOfChannels: channels,
            },
            samples: audio,
          },
        }
      : {}),
    edits: {
      video: { empty: 0, mediaTime: 0, duration: seconds },
      ...(options.audio
        ? { audio: { empty: 0, mediaTime: PRIMING / 48000, duration: seconds } }
        : {}),
    },
  });
}

async function clipOf(bytes: Uint8Array): Promise<ConcatClip> {
  const source = bytesSource(bytes);
  const demuxed = await demux(source);
  const table = demuxed.video?.table;
  const first = table ? await source.read(table.offset[0] ?? 0, table.size[0] ?? 0) : null;
  return { facts: demuxed.facts, splice: spliceFacts(demuxed, first) };
}

const clip = async (options: ClipOptions) => clipOf(await clipBytes(options));

/** A WebM as a browser describes it: nothing this engine can copy from. */
function webm(): ConcatClip {
  return {
    splice: null,
    facts: {
      container: 'webm',
      demuxed: false,
      notDemuxed: 'not-mp4',
      duration: 4,
      size: 500_000,
      video: {
        codec: 'vp09.00.10.08',
        family: 'vp9',
        width: 1280,
        height: 720,
        rotation: 0,
        mirrored: false,
        matrix: null,
        frameRate: 30,
        bitRate: 900_000,
        frameCount: null,
        keyframes: [],
        colorSpace: null,
      },
      audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: 96_000 },
    },
  };
}

function caps(count: number, changes: Partial<ConcatCapabilities> = {}): ConcatCapabilities {
  return {
    webCodecs: true,
    encodeVideo: {
      avc: { codec: 'avc1.64001f', hardware: false },
      vp9: { codec: 'vp09.00.31.08', hardware: false },
    },
    encodeAudio: {
      aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 },
      opus: { codec: 'opus', sampleRate: 48000, channels: 2 },
    },
    clips: Array.from({ length: count }, () => ({
      decodeVideo: true,
      decodeAudio: true,
      playsInElement: true,
    })),
    ...changes,
  };
}

const notesOf = (readout: ReturnType<typeof describeJoin>) =>
  readout.sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
const statsOf = (readout: ReturnType<typeof describeJoin>) => {
  const section = readout.sections[0];
  return section?.kind === 'stats'
    ? Object.fromEntries(section.stats.map((stat) => [stat.label, stat]))
    : {};
};

describe('meta', () => {
  it('takes several videos, as many as the page lists', () => {
    expect(meta.accepts?.kinds).toEqual(['video/*']);
    expect(meta.accepts?.minFiles).toBe(2);
    expect(meta.accepts?.maxFiles).toBe(MAX_CLIPS);
    expect(meta.limits?.maxFiles).toBe(MAX_CLIPS);
    expect(meta.produces?.kinds).toEqual(['video/mp4', 'video/webm']);
  });
});

describe('options', () => {
  it('start as a join that changes nothing it does not have to', () => {
    expect(Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.default]))).toEqual(
      DEFAULTS,
    );
    expect(requestFor(DEFAULTS)).toEqual({
      size: 'first',
      framing: 'fit',
      audio: 'keep',
      container: 'auto',
    });
  });

  it('carry every choice to the engine', () => {
    expect(requestFor({ size: '720p', framing: 'fill', audio: 'drop', format: 'webm' })).toEqual({
      size: '720p',
      framing: 'fill',
      audio: 'drop',
      container: 'webm',
    });
    expect(requestFor({ ...DEFAULTS, size: 'largest', format: 'mp4' })).toMatchObject({
      size: 'largest',
      container: 'mp4',
    });
    expect(requestFor({ ...DEFAULTS, size: '1080p' }).size).toBe('1080p');
  });
});

describe('small helpers', () => {
  it('writes lengths to the millisecond without trailing zeros', () => {
    expect(timeText(2)).toBe('0:02');
    expect(timeText(1.5)).toBe('0:01.5');
    expect(timeText(75.25)).toBe('1:15.25');
    expect(timeText(-1)).toBe('0:00');
  });

  it('moves a clip one place and leaves the list alone where it cannot', () => {
    const items = ['a', 'b', 'c'];
    expect(moveItem(items, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(items, 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(items, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(moveItem(items, 2, 1)).toBe(items);
    expect(moveItem(items, 5, -1)).toBe(items);
    expect(items).toEqual(['a', 'b', 'c']);
  });

  it('names the saved file by its format', () => {
    expect(outputName('mp4')).toBe('merged-video.mp4');
    expect(outputName('webm')).toBe('merged-video.webm');
  });

  it('says which clip is being joined, then that the file is being finished', () => {
    expect(progressLabel(0, 3, 0)).toBe('Joining clip 1 of 3…');
    expect(progressLabel(1, 3, 0.4)).toBe('Joining clip 2 of 3…');
    expect(progressLabel(2, 3, 0.99)).toBe('Joining clip 3 of 3…');
    expect(progressLabel(7, 3, 0.5)).toBe('Joining clip 3 of 3…');
    expect(progressLabel(2, 3, 1)).toBe(s.finishing);
  });
});

describe('what a row says about its clip', () => {
  it('gives length, picture as shown, codec and sound', async () => {
    expect(describeClip(await clip({ frames: 45, audio: true }))).toEqual({
      length: '0:01.5',
      resolution: '640 × 360',
      codec: 'H.264',
      sound: 'AAC stereo',
      rotated: false,
    });
    expect(describeClip(await clip({ frames: 30, audio: true, channels: 1 })).sound).toBe(
      'AAC mono',
    );
    expect(describeClip(await clip({ frames: 30 })).sound).toBeNull();
  });

  it('shows a clip stored on its side the way it plays', async () => {
    const line = describeClip(await clip({ frames: 30, width: 1920, height: 1080, rotation: 90 }));
    expect(line.resolution).toBe('1,080 × 1,920');
    expect(line.rotated).toBe(true);
  });

  it('describes a clip it cannot demux from what the browser says', () => {
    expect(describeClip(webm())).toEqual({
      length: '0:04',
      resolution: '1,280 × 720',
      codec: 'VP9',
      sound: 'Opus stereo',
      rotated: false,
    });
  });

  it('adds the clips’ lengths', async () => {
    expect(
      totalLength([await clip({ frames: 60 }), await clip({ frames: 45 }), webm()]),
    ).toBeCloseTo(7.5, 6);
    expect(totalLength([])).toBe(0);
  });
});

describe('the summary before joining', () => {
  it('says matching clips are copied, and why', async () => {
    const clips = [
      await clip({ frames: 60, audio: true }),
      await clip({ frames: 45, audio: true }),
    ];
    const request = requestFor(DEFAULTS);
    const plan = planConcat(clips, request, NO_CONCAT_CAPABILITIES);
    expect(modeOf(plan)).toBe('copy');
    const readout = describeJoin(clips, request, plan);
    const stats = statsOf(readout);
    expect(stats[s.totalClips]?.value).toBe('2');
    expect(stats[s.totalDuration]?.value).toBe('0:03.5');
    expect(stats[s.outputResolution]).toMatchObject({ value: '640 × 360', hint: 'MP4 (H.264)' });
    expect(stats[s.mode]).toMatchObject({ value: 'Lossless copy', hint: s.modeCopyHint });
    expect(stats[s.estimate]?.value).toMatch(/KB$/);
    expect(notesOf(readout)).toEqual([s.whyCopy, s.soundCopied]);
  });

  it('gives the same figures before the plan arrives', async () => {
    const clips = [await clip({ frames: 60 }), await clip({ frames: 45 })];
    const stats = statsOf(describeJoin(clips, requestFor(DEFAULTS), null));
    expect(stats[s.totalDuration]?.value).toBe('0:03.5');
    expect(stats[s.mode]?.value).toBe('Lossless copy');
    expect(stats[s.estimate]).toBeUndefined();
  });

  it('names the reason clips are re-encoded, and what that means', async () => {
    const clips = [
      await clip({ frames: 60, audio: true, width: 1280, height: 720 }),
      await clip({ frames: 30, audio: true, width: 480, height: 480 }),
    ];
    const request = requestFor(DEFAULTS);
    const plan = planConcat(clips, request, caps(2));
    expect(modeOf(plan)).toBe('encode');
    const readout = describeJoin(clips, request, plan);
    const stats = statsOf(readout);
    expect(stats[s.mode]).toMatchObject({
      value: 'Re-encode',
      hint: 'Encoded by your browser as MP4 (H.264)',
    });
    expect(stats[s.outputResolution]?.value).toBe('1,280 × 720');
    const notes = notesOf(readout);
    expect(notes[0]).toBe('Re-encoding is needed because the clips have different picture sizes.');
    expect(notes).toContain(s.encodeMeans(1280, 720));
    expect(notes).toContain(s.letterboxed);
    expect(notes).toContain(s.soundCopied);
    const filled = describeJoin(
      clips,
      requestFor({ ...DEFAULTS, framing: 'fill' }),
      planConcat(clips, requestFor({ ...DEFAULTS, framing: 'fill' }), caps(2)),
    );
    expect(notesOf(filled)).toContain(s.cropped);
    expect(notesOf(filled)).not.toContain(s.letterboxed);
  });

  it('still says why when this browser cannot re-encode', async () => {
    const clips = [await clip({ frames: 60 }), webm()];
    const request = requestFor(DEFAULTS);
    expect(() => planConcat(clips, request, NO_CONCAT_CAPABILITIES)).toThrow();
    const readout = describeJoin(clips, request, null);
    expect(statsOf(readout)[s.mode]?.value).toBe('Re-encode');
    expect(notesOf(readout)[0]).toBe(
      'Re-encoding is needed because clip 2 is not an MP4 or MOV file.',
    );
  });

  it('says a chosen size or format is what re-encodes clips that match', async () => {
    const clips = [await clip({ frames: 30 }), await clip({ frames: 30 })];
    const sized = requestFor({ ...DEFAULTS, size: '720p' });
    expect(notesOf(describeJoin(clips, sized, planConcat(clips, sized, caps(2))))[0]).toBe(
      `Re-encoding is needed because ${s.whySizeAsked}.`,
    );
    const webmAsked = requestFor({ ...DEFAULTS, format: 'webm' });
    const plan = planConcat(clips, webmAsked, caps(2));
    const readout = describeJoin(clips, webmAsked, plan);
    expect(notesOf(readout)[0]).toBe(`Re-encoding is needed because ${s.whyWebmAsked}.`);
    expect(statsOf(readout)[s.outputResolution]?.hint).toBe('WebM (VP9)');
  });

  it('says when only the sound is re-encoded, and why', async () => {
    const clips = [await clip({ frames: 60, audio: true }), await clip({ frames: 30 })];
    const request = requestFor(DEFAULTS);
    const plan = planConcat(clips, request, caps(2));
    expect(modeOf(plan)).toBe('hybrid');
    const readout = describeJoin(clips, request, plan);
    expect(statsOf(readout)[s.mode]).toMatchObject({
      value: s.modeHybrid,
      hint: s.modeHybridHint,
    });
    expect(notesOf(readout)).toEqual([
      s.whyCopyPicture,
      `Only the sound is re-encoded, because ${s.whySoundMissing}.`,
    ]);
    // Where sound cannot be encoded the result is silent, and the summary warns of it.
    const silent = planConcat(clips, request, NO_CONCAT_CAPABILITIES);
    expect(describeJoin(clips, request, silent).sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.soundLost,
    });
  });

  it('says what happens to sound that is removed or absent', async () => {
    const withSound = [
      await clip({ frames: 30, audio: true }),
      await clip({ frames: 30, audio: true }),
    ];
    const dropped = requestFor({ ...DEFAULTS, audio: 'drop' });
    expect(
      notesOf(
        describeJoin(withSound, dropped, planConcat(withSound, dropped, NO_CONCAT_CAPABILITIES)),
      ),
    ).toContain(s.soundRemoved);
    const silent = [await clip({ frames: 30 }), await clip({ frames: 30 })];
    const kept = requestFor(DEFAULTS);
    expect(
      notesOf(describeJoin(silent, kept, planConcat(silent, kept, NO_CONCAT_CAPABILITIES))),
    ).toContain(s.soundNone);
  });

  it('passes on what the browser could not do as asked', async () => {
    const clips = [await clip({ frames: 60, audio: true }), webm()];
    const request = requestFor(DEFAULTS);
    const firefox = caps(2, {
      encodeVideo: { vp9: { codec: 'vp09.00.31.08', hardware: false } },
      encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
    });
    const notes = notesOf(describeJoin(clips, request, planConcat(clips, request, firefox)));
    expect(notes).toContain(s.webmInstead);
    expect(notes).toContain(s.slow);
    expect(notes).toContain(s.soundEncoded);
  });
});

describe('reasons in words', () => {
  it('has a phrase for every obstacle', () => {
    const codes = [
      'not-mp4',
      'fragmented',
      'codec',
      'unclean-start',
      'codecs-differ',
      'sizes-differ',
      'rotations-differ',
      'settings-differ',
      'size-asked',
      'webm-asked',
    ] as const;
    const phrases = codes.map((code) => obstacleText({ code, clip: 2 }));
    expect(new Set(phrases).size).toBe(codes.length);
    for (const phrase of phrases) expect(phrase.length).toBeGreaterThan(10);
    expect(obstacleText({ code: 'not-mp4', clip: 0 })).toBe('clip 1 is not an MP4 or MOV file');
    expect(obstacleText({ code: 'unclean-start', clip: 2 })).toMatch(/^clip 3 /);
  });

  it('joins a few reasons into one sentence and stops at three', () => {
    expect(whyEncode([{ code: 'sizes-differ' }, { code: 'webm-asked' }])).toBe(
      `Re-encoding is needed because ${s.whySizes} and ${s.whyWebmAsked}.`,
    );
    const many = whyEncode([
      { code: 'not-mp4', clip: 0 },
      { code: 'not-mp4', clip: 1 },
      { code: 'not-mp4', clip: 2 },
      { code: 'not-mp4', clip: 3 },
    ]);
    expect(many).toContain('clip 3');
    expect(many).not.toContain('clip 4');
  });
});

describe('a refusal, said for a set of clips', () => {
  const said = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      const worded = wordRefusal(error);
      if (worded instanceof ToolError) return { message: worded.message, detail: worded.detail };
      throw error;
    }
    throw new Error('expected a refusal');
  };

  it('names the clip this browser cannot read', async () => {
    const clips = [await clip({ frames: 30 }), webm()];
    const blind = caps(2);
    blind.clips[1] = { decodeVideo: false, decodeAudio: false, playsInElement: false };
    expect(said(() => planConcat(clips, requestFor(DEFAULTS), blind))).toEqual({
      message: 'This browser cannot read the picture in clip 2.',
      detail: s.cannotDecodeDetail,
    });
  });

  it('says what still works where the encoder fails its test', async () => {
    const clips = [await clip({ frames: 30 }), webm()];
    const broken = caps(2, { encodeVideo: {}, encoderFailedTest: true });
    expect(said(() => planConcat(clips, requestFor(DEFAULTS), broken))).toEqual({
      message: s.cannotReencode,
      detail: s.encoderFailedDetail,
    });
  });

  it('suggests a smaller size where the encoder will not take this one', async () => {
    const clips = [await clip({ frames: 30 }), webm()];
    expect(
      said(() =>
        planConcat(clips, requestFor({ ...DEFAULTS, size: '1080p' }), caps(2, { encodeVideo: {} })),
      ),
    ).toEqual({
      message: 'This browser cannot encode video of 1,920 × 1,080 pixels.',
      detail: s.smallerSizeDetail,
    });
  });

  it('names a clip with no picture or no length, and a result too large', async () => {
    const good = await clip({ frames: 30 });
    const blank = { ...good, facts: { ...good.facts, video: null } };
    expect(said(() => planConcat([good, blank], requestFor(DEFAULTS), caps(2))).message).toBe(
      'Clip 2 has no video track.',
    );
    const endless: ConcatClip = { splice: null, facts: { ...good.facts, duration: null } };
    expect(said(() => planConcat([endless, good], requestFor(DEFAULTS), caps(2))).message).toBe(
      'Clip 1 does not say how long it is, so it cannot be joined.',
    );
    const huge = { ...good, facts: { ...good.facts, size: 2 * 1024 * 1024 * 1024 } };
    expect(said(() => planConcat([huge, good], requestFor(DEFAULTS), caps(2)))).toEqual({
      message:
        'The joined video would be larger than about 1,024 MB, the most this browser can assemble here.',
      detail: s.tooLargeDetail,
    });
    expect(said(() => planConcat([], requestFor(DEFAULTS), caps(0))).message).toBe(s.needMore);
  });

  it('passes on anything that is not a refusal', () => {
    const other = new Error('boom');
    expect(wordRefusal(other)).toBe(other);
    expect(wordRefusal('text')).toBe('text');
  });
});

describe('a whole join, as the page runs it', () => {
  async function run(inputs: Uint8Array[], options: Options = DEFAULTS) {
    const clips = await Promise.all(inputs.map((bytes) => clipOf(bytes)));
    const plan = planConcat(clips, requestFor(options), NO_CONCAT_CAPABILITIES);
    const parts = await runConcat(
      inputs.map((bytes) => bytesSource(bytes)),
      plan,
    );
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    return { plan, output: await demux(bytesSource(bytes)) };
  }

  it('joins the two clips the browser tests use into one playable file', async () => {
    // The clips `tool.e2e.ts` falls back to where a browser has no encoder.
    const { plan, output } = await run([await syntheticClip(60), await syntheticClip(30)]);
    expect(modeOf(plan)).toBe('copy');
    expect(output.facts.duration).toBeCloseTo(3, 3);
    expect(output.video?.table.count).toBe(90);
    expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([
      0, 1, 2,
    ]);
  });

  it('joins clips with sound into one file with one sound track', async () => {
    const { plan, output } = await run([
      await clipBytes({ frames: 60, audio: true }),
      await clipBytes({ frames: 45, audio: true }),
      await clipBytes({ frames: 30, audio: true }),
    ]);
    expect(plan.lossless).toBe(true);
    expect(output.facts.duration).toBeCloseTo(4.5, 2);
    expect(output.video?.table.count).toBe(135);
    expect(output.facts.audio).toMatchObject({ family: 'aac', channels: 2, sampleRate: 48000 });
    // About 4.5 seconds of packets, give or take the priming and one packet a join.
    const packets = output.audio?.table.count ?? 0;
    expect(Math.abs(packets - (4.5 * 48000) / 1024)).toBeLessThan(6);
  });

  it('leaves the sound out when asked, still without re-encoding', async () => {
    const { plan, output } = await run(
      [await clipBytes({ frames: 60, audio: true }), await clipBytes({ frames: 30, audio: true })],
      { ...DEFAULTS, audio: 'drop' },
    );
    expect(plan.lossless).toBe(true);
    expect(output.audio).toBeNull();
    expect(output.facts.duration).toBeCloseTo(3, 3);
  });

  it('refuses clips that differ where nothing can re-encode them, in words', async () => {
    const refused = await run([
      await clipBytes({ frames: 30 }),
      await clipBytes({ frames: 30, width: 320, height: 240 }),
    ]).catch((error: unknown) => wordRefusal(error));
    expect(refused).toMatchObject({
      name: 'ToolError',
      message:
        'These clips differ, so joining them means re-encoding, which this browser cannot do.',
      detail: s.cannotReencodeDetail,
    });
  });
});
