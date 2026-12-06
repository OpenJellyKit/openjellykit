import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  bytesSource,
  MAX_MOOV_BYTES,
  parseIso6709,
  playbackType,
  presentedSize,
  readMediaContainer,
  readMediaFile,
  sniffContainer,
  type ByteSource,
  type MediaInfo,
} from './index';
import { readAudioSpecificConfig } from './codecs';
import { readVint, parseTagDuration } from './matroska';
import { s } from './strings';
import {
  ascii,
  audioEntry,
  be,
  box,
  box64,
  bytes,
  concat,
  EBML,
  ebmlHeader,
  el,
  elFloat,
  elString,
  elUint,
  elUnknown,
  esds,
  ftyp,
  fullBox,
  itunesMeta,
  mdhd,
  mvhd,
  quickTimeMeta,
  stsz,
  stts,
  tkhd,
  trak,
  udtaText,
  utf8,
  visualEntry,
  zeros,
} from './testing';

const read = (b: Uint8Array) => readMediaContainer(bytesSource(b));

/** A source that records how many bytes were asked for, to prove the media data is never read. */
function countingSource(b: Uint8Array): ByteSource & { readBytes: () => number } {
  const inner = bytesSource(b);
  let total = 0;
  return {
    size: inner.size,
    read: async (offset, length) => {
      const out = await inner.read(offset, length);
      total += out.length;
      return out;
    },
    readBytes: () => total,
  };
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected a rejection');
}

// 2024-01-02T03:04:05Z in seconds since 1904-01-01.
const MAC_2024 = 1704164645 + 2082844800;

const AVC_HIGH_40 = box('avcC', bytes(1, 0x64, 0x00, 0x28, 0xff, 0xe0));
// AAC LC, 48 kHz, stereo: 00010 0011 0010 000.
const ASC_LC_48K_STEREO = bytes(0x11, 0x90);

function videoTrak(o: { rotation?: 0 | 90 | 180 | 270; entry?: Uint8Array } = {}) {
  return trak({
    tkhd: tkhd({ id: 1, duration: 10010, width: 1920, height: 1080, rotation: o.rotation }),
    mdhd: mdhd({ timescale: 30000, duration: 300300, language: 'eng' }),
    handler: 'vide',
    entry: o.entry ?? visualEntry('avc1', 1920, 1080, AVC_HIGH_40),
    stts: stts([[300, 1001]]),
    stsz: stsz({ fixed: 5000, count: 300 }),
  });
}

function audioTrak(entry?: Uint8Array) {
  return trak({
    tkhd: tkhd({ id: 2, duration: 10000 }),
    mdhd: mdhd({ timescale: 48000, duration: 480000, language: 'fra' }),
    handler: 'soun',
    entry: entry ?? audioEntry('mp4a', 2, 48000, esds(0x40, ASC_LC_48K_STEREO)),
    stts: stts([[469, 1024]]),
    stsz: stsz([...Array(469)].map(() => 400)),
  });
}

function movie(...extra: Uint8Array[]) {
  return box(
    'moov',
    mvhd({ timescale: 1000, duration: 10010, created: MAC_2024, modified: MAC_2024 }),
    videoTrak(),
    audioTrak(),
    ...extra,
  );
}

describe('ISO base media: MP4 and MOV', () => {
  it('reads duration, dates, tracks, codecs and averages from a plain MP4', async () => {
    const file = concat(
      ftyp('isom', ['isom', 'iso2', 'avc1', 'mp41']),
      movie(),
      box('mdat', zeros(64)),
    );
    const info = await read(file);
    expect(info.container).toBe('mp4');
    expect(info.family).toBe('iso-bmff');
    expect(info.brands).toEqual({
      major: 'isom',
      minor: 0x200,
      compatible: ['isom', 'iso2', 'avc1', 'mp41'],
    });
    expect(info.durationSeconds).toBeCloseTo(10.01, 6);
    expect(info.created).toBe('2024-01-02T03:04:05.000Z');
    expect(info.modified).toBe('2024-01-02T03:04:05.000Z');
    expect(info.fragmented).toBe(false);
    expect(info.warnings).toEqual([]);
    expect(info.overallBitRate).toBeCloseTo((file.length * 8) / 10.01, 6);

    const [video, audio] = info.tracks;
    expect(video).toMatchObject({
      id: 1,
      kind: 'video',
      codec: {
        id: 'avc1',
        family: 'h264',
        string: 'avc1.640028',
        profile: 100,
        level: 40,
        encrypted: false,
      },
      width: 1920,
      height: 1080,
      displayWidth: 1920,
      displayHeight: 1080,
      rotation: 0,
      mirrored: false,
      language: 'eng',
      frameCount: 300,
      totalBytes: 1_500_000,
      isDefault: true,
      channels: null,
    });
    expect(video?.durationSeconds).toBeCloseTo(10.01, 9);
    expect(video?.frameRate).toBeCloseTo(30000 / 1001, 9);
    expect(video?.bitRate).toBeCloseTo((1_500_000 * 8) / 10.01, 6);

    expect(audio).toMatchObject({
      id: 2,
      kind: 'audio',
      codec: { id: 'mp4a', family: 'aac', string: 'mp4a.40.2', profile: 2 },
      channels: 2,
      sampleRate: 48000,
      bitDepth: null,
      language: 'fra',
      frameCount: 469,
      totalBytes: 469 * 400,
      width: null,
      rotation: null,
    });
    expect(audio?.durationSeconds).toBe(10);
    expect(playbackType(info)).toBe('video/mp4; codecs="avc1.640028, mp4a.40.2"');
  });

  it('finds the index after the media data without reading the media data', async () => {
    const mdat = box('mdat', zeros(2_000_000));
    const file = concat(ftyp('mp42'), mdat, movie());
    const source = countingSource(file);
    const info = await readMediaContainer(source);
    expect(info.tracks).toHaveLength(2);
    expect(source.readBytes()).toBeLessThan(20_000);
  });

  it('averages over the presented duration, not the encoder delay an edit list cuts', async () => {
    // As ffmpeg writes x264 with B-frames: 90 frames of 1001/30000 s, a media header 1001 ticks
    // longer than the frames (the delay), and a track header of the presented 3.003 s.
    const video = trak({
      tkhd: tkhd({ id: 1, duration: 3003, width: 1280, height: 720 }),
      mdhd: mdhd({ timescale: 30000, duration: 91091 }),
      handler: 'vide',
      entry: visualEntry('avc1', 1280, 720, AVC_HIGH_40),
      stts: stts([[90, 1001]]),
      stsz: stsz({ fixed: 1000, count: 90 }),
    });
    const info = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1000, duration: 3003 }), video)),
    );
    const track = info.tracks[0];
    expect(track?.durationSeconds).toBeCloseTo(3.003, 9);
    expect(track?.frameRate).toBeCloseTo(30000 / 1001, 9);
    expect(track?.bitRate).toBeCloseTo((90_000 * 8) / 3.003, 6);
  });

  it('follows a 64-bit box size', async () => {
    const file = concat(ftyp('isom'), box64('mdat', zeros(100)), movie());
    const info = await read(file);
    expect(info.tracks).toHaveLength(2);
    expect(info.warnings).toEqual([]);
  });

  it('reads a moov whose size is zero, meaning "to the end of the file"', async () => {
    const full = movie();
    const zeroSized = concat(be(0, 4), full.subarray(4));
    const info = await read(concat(ftyp('isom'), box('mdat', zeros(10)), zeroSized));
    expect(info.tracks).toHaveLength(2);
  });

  it('says the index is missing when a box declares 5 GB in a small file', async () => {
    const file = concat(ftyp('isom'), box64('mdat', zeros(32), 5 * 1024 ** 3));
    const error = await rejection(read(file));
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.noIndex);
  });

  it('copes with a 64-bit size beyond what a number holds exactly', async () => {
    const file = concat(
      ftyp('isom'),
      concat(be(1, 4), ascii('mdat'), bytes(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff)),
    );
    const error = await rejection(read(file));
    expect(error.message).toBe(s.noIndex);
  });

  it('reads what is there of a cut-short index and says it is cut short', async () => {
    const full = concat(ftyp('isom'), movie());
    const cut = full.subarray(0, full.length - 1000);
    const info = await read(cut);
    expect(info.warnings).toContain('truncated');
    expect(info.tracks.length).toBeGreaterThanOrEqual(1);
    expect(info.tracks[0]?.codec.string).toBe('avc1.640028');
  });

  it('says a recording with no index has no index', async () => {
    const error = await rejection(read(concat(ftyp('isom'), box('mdat', zeros(500)))));
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.noIndex);
  });

  it('refuses an index larger than the cap before reading it', async () => {
    const file = concat(ftyp('isom'), be(MAX_MOOV_BYTES + 8, 4), ascii('moov'), zeros(64));
    const error = await rejection(read(file));
    expect(error.message).toBe(s.indexTooLarge(64));
  });

  it('stops at a box that claims to be smaller than its own header', async () => {
    const broken = concat(be(4, 4), ascii('junk'), zeros(8));
    const file = concat(
      ftyp('isom'),
      box('moov', mvhd({ timescale: 1000, duration: 5000 }), broken, videoTrak()),
    );
    const info = await read(file);
    expect(info.warnings).toContain('damaged');
    expect(info.durationSeconds).toBe(5);
    expect(info.tracks).toHaveLength(0);
  });

  it('survives boxes nested thousands deep', async () => {
    let nested = box('free');
    for (let i = 0; i < 3000; i++) nested = box('trak', nested);
    const file = concat(ftyp('isom'), box('moov', mvhd({ timescale: 600, duration: 600 }), nested));
    const info = await read(file);
    expect(info.durationSeconds).toBe(1);
    expect(info.tracks).toHaveLength(1);
    expect(info.tracks[0]?.kind).toBe('other');
  });

  it('caps a sample table that lies about its entry count', async () => {
    const lying = fullBox('stts', 0, 0, be(0xffffffff, 4), be(10, 4), be(512, 4));
    const lyingSizes = fullBox('stsz', 0, 0, be(0, 4), be(0xffffffff, 4), be(100, 4), be(200, 4));
    const t = trak({
      tkhd: tkhd({ id: 1, width: 640, height: 480 }),
      mdhd: mdhd({ timescale: 1000, duration: 0 }),
      handler: 'vide',
      entry: visualEntry('avc1', 640, 480, AVC_HIGH_40),
      stts: lying,
      stsz: lyingSizes,
    });
    const info = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1000, duration: 0 }), t)),
    );
    expect(info.warnings).toContain('truncated');
    const [video] = info.tracks;
    expect(video?.frameCount).toBe(2);
    expect(video?.totalBytes).toBe(300);
    // Duration comes from the timing table when the media header says zero.
    expect(video?.durationSeconds).toBeCloseTo(5.12, 9);
  });

  it.each([
    [90, { width: 1080, height: 1920 }],
    [180, { width: 1920, height: 1080 }],
    [270, { width: 1080, height: 1920 }],
  ] as const)(
    'reads a %i° rotation and swaps the shown size when needed',
    async (rotation, shown) => {
      const file = concat(
        ftyp('isom'),
        box('moov', mvhd({ timescale: 1000, duration: 1000 }), videoTrak({ rotation })),
      );
      const [video] = (await read(file)).tracks;
      expect(video?.rotation).toBe(rotation);
      expect(video?.mirrored).toBe(false);
      expect(presentedSize(video!)).toEqual(shown);
    },
  );

  it('notices a mirrored picture', async () => {
    const t = trak({
      tkhd: tkhd({ id: 1, width: 640, height: 480, mirror: true }),
      mdhd: mdhd({ timescale: 1000, duration: 1000 }),
      handler: 'vide',
      entry: visualEntry('avc1', 640, 480),
    });
    const [video] = (
      await read(concat(ftyp('isom'), box('moov', mvhd({ timescale: 1000, duration: 1000 }), t)))
    ).tracks;
    expect(video).toMatchObject({ mirrored: true, rotation: 0 });
  });

  it('reads version 1 headers with 64-bit times and durations', async () => {
    const moov = box(
      'moov',
      mvhd({ timescale: 90000, duration: 2 ** 33, created: MAC_2024, version: 1 }),
      trak({
        tkhd: tkhd({ id: 7, version: 1, width: 320, height: 240 }),
        mdhd: mdhd({ timescale: 90000, duration: 2 ** 33, version: 1, language: 'jpn' }),
        handler: 'vide',
        entry: visualEntry('avc1', 320, 240),
      }),
    );
    const info = await read(concat(ftyp('isom'), moov));
    expect(info.durationSeconds).toBeCloseTo(2 ** 33 / 90000, 6);
    expect(info.created).toBe('2024-01-02T03:04:05.000Z');
    expect(info.tracks[0]).toMatchObject({ id: 7, language: 'jpn', width: 320 });
  });

  it('treats a zero creation time and an unknown duration as not recorded', async () => {
    const moov = box('moov', mvhd({ timescale: 1000, duration: 0xffffffff }));
    const info = await read(concat(ftyp('isom'), moov));
    expect(info.created).toBeNull();
    expect(info.durationSeconds).toBeNull();
    expect(info.overallBitRate).toBeNull();
  });

  it('reads the undetermined language as none', async () => {
    const t = trak({
      tkhd: tkhd({ id: 1 }),
      mdhd: mdhd({ timescale: 1000, duration: 1000, language: 'und' }),
      handler: 'soun',
      entry: audioEntry('mp4a', 1, 44100),
    });
    const info = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1000, duration: 1000 }), t)),
    );
    expect(info.tracks[0]).toMatchObject({ language: null, channels: 1, sampleRate: 44100 });
  });

  it('builds the HEVC codec string as the standard does', async () => {
    const hvcC = box('hvcC', bytes(1, 0x01, 0x60, 0, 0, 0, 0xb0, 0, 0, 0, 0, 0, 93), zeros(10));
    const file = concat(
      ftyp('isom'),
      box(
        'moov',
        mvhd({ timescale: 1000, duration: 1000 }),
        videoTrak({ entry: visualEntry('hvc1', 3840, 2160, hvcC) }),
      ),
    );
    const [video] = (await read(file)).tracks;
    expect(video?.codec).toMatchObject({
      family: 'hevc',
      string: 'hvc1.1.6.L93.B0',
      profile: 1,
      level: 93,
    });
  });

  it('builds AV1 and VP9 codec strings', async () => {
    const av1 = visualEntry('av01', 1920, 1080, box('av1C', bytes(0x81, 0x08, 0x4c, 0x00)));
    const vp9 = visualEntry(
      'vp09',
      1920,
      1080,
      fullBox('vpcC', 1, 0, bytes(0, 31, 0x80, 1, 1, 1), zeros(2)),
    );
    const one = await read(
      concat(
        ftyp('isom'),
        box('moov', mvhd({ timescale: 1, duration: 1 }), videoTrak({ entry: av1 })),
      ),
    );
    const two = await read(
      concat(
        ftyp('isom'),
        box('moov', mvhd({ timescale: 1, duration: 1 }), videoTrak({ entry: vp9 })),
      ),
    );
    expect(one.tracks[0]?.codec).toMatchObject({ family: 'av1', string: 'av01.0.08M.10' });
    expect(two.tracks[0]?.codec).toMatchObject({ family: 'vp9', string: 'vp09.00.31.08' });
  });

  it('reads HE-AAC with its output rate, MP3 in MP4, and Opus', async () => {
    // AOT 5, 24 kHz core, stereo, 48 kHz output, then AOT 2.
    const he = audioEntry('mp4a', 2, 0, esds(0x40, bytes(0x2b, 0x11, 0x88, 0x00)));
    const mp3 = audioEntry('mp4a', 2, 44100, esds(0x6b, zeros(0)));
    const opus = audioEntry('Opus', 2, 48000, box('dOps', zeros(11)));
    const one = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(he))),
    );
    const two = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(mp3))),
    );
    const three = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(opus))),
    );
    expect(one.tracks[0]).toMatchObject({
      codec: { family: 'aac', string: 'mp4a.40.5', profile: 5 },
      sampleRate: 48000,
      channels: 2,
    });
    expect(two.tracks[0]?.codec).toMatchObject({ family: 'mp3', string: 'mp4a.6B' });
    expect(three.tracks[0]?.codec).toMatchObject({ family: 'opus', string: 'opus' });
  });

  it('reads HE-AAC signalled the backward-compatible way, as Apple writes it', async () => {
    // The esds of a 48 kHz stereo HE-AAC track from Apple's encoder: an AAC-LC config at 24 kHz,
    // then the 0x2B7 sync extension saying SBR is present with a 48 kHz output rate.
    const apple = audioEntry('mp4a', 2, 48000, esds(0x40, bytes(0x13, 0x10, 0x56, 0xe5, 0x98)));
    const info = await read(
      concat(ftyp('isom'), box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(apple))),
    );
    expect(info.tracks[0]).toMatchObject({
      codec: { family: 'aac', string: 'mp4a.40.5', profile: 5 },
      sampleRate: 48000,
      channels: 2,
    });
    // The same with the 0x548 extension for parametric stereo over a mono core: HE-AAC v2.
    expect(readAudioSpecificConfig(bytes(0x13, 0x08, 0x56, 0xe5, 0x9d, 0x48, 0x80))).toEqual({
      objectType: 29,
      sampleRate: 48000,
      channels: 2,
    });
    // A plain AAC-LC config stays AAC-LC.
    expect(readAudioSpecificConfig(ASC_LC_48K_STEREO)?.objectType).toBe(2);
  });

  it('reads QuickTime sound descriptions of version 1 and 2', async () => {
    const v1 = box(
      'lpcm',
      zeros(6),
      be(1, 2),
      be(1, 2),
      zeros(6),
      be(2, 2),
      be(24, 2),
      zeros(4),
      be(44100 * 65536, 4),
      zeros(16),
    );
    const rate = new Uint8Array(8);
    new DataView(rate.buffer).setFloat64(0, 96000);
    const v2 = box(
      'lpcm',
      zeros(6),
      be(1, 2),
      be(2, 2),
      zeros(6),
      be(3, 2),
      be(16, 2),
      be(0xfffe, 2),
      zeros(2),
      be(65536, 4),
      be(72, 4),
      rate,
      be(6, 4),
      be(0x7f000000, 4),
      be(24, 4),
      zeros(16),
    );
    const one = await read(
      concat(
        ftyp('qt  ', ['qt  ']),
        box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(v1)),
      ),
    );
    const two = await read(
      concat(
        ftyp('qt  ', ['qt  ']),
        box('moov', mvhd({ timescale: 1, duration: 1 }), audioTrak(v2)),
      ),
    );
    expect(one.container).toBe('mov');
    expect(one.tracks[0]).toMatchObject({
      codec: { family: 'pcm' },
      channels: 2,
      sampleRate: 44100,
      bitDepth: 24,
    });
    expect(two.tracks[0]).toMatchObject({ channels: 6, sampleRate: 96000, bitDepth: 24 });
  });

  it('marks an encrypted track and names its original codec', async () => {
    const sinf = box(
      'sinf',
      box('frma', ascii('avc1')),
      fullBox('schm', 0, 0, ascii('cenc'), be(0x10000, 4)),
    );
    const file = concat(
      ftyp('isom'),
      box(
        'moov',
        mvhd({ timescale: 1, duration: 1 }),
        videoTrak({ entry: visualEntry('encv', 1280, 720, AVC_HIGH_40, sinf) }),
      ),
    );
    const info = await read(file);
    expect(info.tracks[0]?.codec).toMatchObject({
      id: 'avc1',
      family: 'h264',
      string: 'avc1.640028',
      encrypted: true,
    });
    expect(info.warnings).toContain('encrypted');
  });

  it('reads HDR transfer from the colour box', async () => {
    const colr = box('colr', ascii('nclx'), be(9, 2), be(16, 2), be(9, 2), bytes(0));
    const file = concat(
      ftyp('isom'),
      box(
        'moov',
        mvhd({ timescale: 1, duration: 1 }),
        videoTrak({ entry: visualEntry('hvc1', 3840, 2160, colr) }),
      ),
    );
    expect((await read(file)).tracks[0]?.hdr).toBe('pq');
  });

  it('flags a fragmented file and takes its duration from mehd', async () => {
    const mvex = box('mvex', fullBox('mehd', 0, 0, be(45000, 4)), fullBox('trex', 0, 0, zeros(20)));
    const file = concat(
      ftyp('iso6', ['iso6', 'dash']),
      box('moov', mvhd({ timescale: 1000, duration: 0 }), mvex),
      box('moof', zeros(16)),
    );
    const info = await read(file);
    expect(info.fragmented).toBe(true);
    expect(info.warnings).toContain('fragmented');
    expect(info.durationSeconds).toBe(45);
  });

  it('reads iTunes tags, QuickTime keys and the location with Unicode intact', async () => {
    const title = 'Café 東京 🎬';
    const udta = box(
      'udta',
      itunesMeta([
        ['©nam', title],
        ['©too', 'Lavf60.3.100'],
      ]),
    );
    const meta = quickTimeMeta([
      ['com.apple.quicktime.make', 'Apple'],
      ['com.apple.quicktime.model', 'iPhone 15'],
      ['com.apple.quicktime.location.ISO6709', '+51.5007-000.1246+012.300/'],
      ['com.apple.quicktime.creationdate', '2024-05-01T10:00:00+0100'],
    ]);
    const info = await read(concat(ftyp('qt  ', ['qt  ']), movie(udta, meta)));
    expect(info.tags).toEqual([
      { key: 'title', value: title },
      { key: 'encoder', value: 'Lavf60.3.100' },
      { key: 'make', value: 'Apple' },
      { key: 'model', value: 'iPhone 15' },
      { key: 'creationDate', value: '2024-05-01T10:00:00+0100' },
    ]);
    expect(info.location).toEqual({
      latitude: 51.5007,
      longitude: -0.1246,
      altitude: 12.3,
      raw: '+51.5007-000.1246+012.300/',
    });
  });

  it('reads the Android ©xyz location and QuickTime text atoms', async () => {
    const udta = box('udta', udtaText('©xyz', '-33.8568+151.2153/'), udtaText('©nam', 'Harbour'));
    const info = await read(concat(ftyp('mp42'), movie(udta)));
    expect(info.location).toMatchObject({
      latitude: -33.8568,
      longitude: 151.2153,
      altitude: null,
    });
    expect(info.tags).toEqual([{ key: 'title', value: 'Harbour' }]);
  });

  it('strips control characters from tags so they cannot disguise themselves', async () => {
    const udta = box('udta', itunesMeta([['©nam', 'a\u0000b\u001bc\u202e']]));
    const info = await read(concat(ftyp('isom'), movie(udta)));
    expect(info.tags[0]?.value).toBe('abc');
  });

  it('ignores a tag named like an object property', async () => {
    const udta = box('udta', itunesMeta([['__pr', 'x']]));
    const info = await read(concat(ftyp('isom'), movie(udta)));
    expect(info.tags).toEqual([]);
  });

  it('names the container from its brand, or MOV when there is no ftyp', async () => {
    const m4v = await read(concat(ftyp('M4V ', ['M4V ', 'mp42']), movie()));
    const gp = await read(concat(ftyp('3gp5', ['3gp5']), movie()));
    const bare = await read(concat(box('wide'), box('mdat', zeros(4)), movie()));
    expect([m4v.container, gp.container, bare.container]).toEqual(['m4v', '3gp', 'mov']);
  });

  it('reads compact sample sizes (stz2)', async () => {
    const stz2 = fullBox('stz2', 0, 0, zeros(3), bytes(4), be(3, 4), bytes(0x12, 0x30));
    const t = trak({
      tkhd: tkhd({ id: 1, width: 10, height: 10 }),
      mdhd: mdhd({ timescale: 1, duration: 3 }),
      handler: 'vide',
      entry: visualEntry('mp4v', 10, 10),
      stsz: stz2,
    });
    const [video] = (
      await read(concat(ftyp('isom'), box('moov', mvhd({ timescale: 1, duration: 3 }), t)))
    ).tracks;
    expect(video).toMatchObject({ frameCount: 3, totalBytes: 6, frameRate: 1 });
  });

  it('stops when the caller cancels', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await rejection(
      readMediaContainer(bytesSource(concat(ftyp('isom'), movie())), { signal: controller.signal }),
    );
    expect(error.name).toBe('AbortError');
  });

  it('reads a Blob through slices', async () => {
    const file = concat(ftyp('isom'), movie());
    const info = await readMediaFile(new Blob([file.slice()]));
    expect(info.tracks).toHaveLength(2);
  });
});

function trackEntry(...children: Uint8Array[]) {
  return el(EBML.trackEntry, ...children);
}

const VP9_PRIVATE = bytes(1, 1, 0, 2, 1, 31, 3, 1, 8);

function webmTracks() {
  return el(
    EBML.tracks,
    trackEntry(
      elUint(EBML.trackNumber, 1),
      elUint(EBML.trackUid, 0x1234),
      elUint(EBML.trackType, 1),
      elString(EBML.codecId, 'V_VP9'),
      el(EBML.codecPrivate, VP9_PRIVATE),
      elUint(EBML.defaultDuration, 33_333_333),
      el(EBML.video, elUint(EBML.pixelWidth, 1280), elUint(EBML.pixelHeight, 720)),
    ),
    trackEntry(
      elUint(EBML.trackNumber, 2),
      elUint(EBML.trackUid, 0xabcdef0123),
      elUint(EBML.trackType, 2),
      elString(EBML.codecId, 'A_OPUS'),
      elString(EBML.language, 'spa'),
      elString(EBML.name, 'Español — comentario 🎙'),
      elUint(EBML.flagDefault, 0),
      el(EBML.audio, elFloat(EBML.samplingFrequency, 48000), elUint(EBML.channels, 2)),
    ),
  );
}

function webmInfo(withDuration = true) {
  // 2024-01-02T03:04:05Z in nanoseconds since 2001-01-01.
  const date = (1704164645 - 978307200) * 1e9;
  return el(
    EBML.info,
    elUint(EBML.timestampScale, 1_000_000),
    ...(withDuration ? [elFloat(EBML.duration, 12345)] : []),
    el(EBML.dateUtc, be(date, 8)),
    elString(EBML.muxingApp, 'Lavf60.3.100'),
    elString(EBML.writingApp, 'Lavf60.3.100'),
  );
}

const CLUSTER = el(EBML.cluster, elUint(EBML.timecode, 0), zeros(64));

describe('Matroska and WebM', () => {
  it('reads the header, info and tracks of a WebM file', async () => {
    const file = concat(ebmlHeader('webm'), el(EBML.segment, webmInfo(), webmTracks(), CLUSTER));
    const info = await read(file);
    expect(info.container).toBe('webm');
    expect(info.family).toBe('matroska');
    expect(info.docType).toEqual({ name: 'webm', version: 4 });
    expect(info.durationSeconds).toBeCloseTo(12.345, 9);
    expect(info.created).toBe('2024-01-02T03:04:05.000Z');
    expect(info.tags).toEqual([
      { key: 'muxingApp', value: 'Lavf60.3.100' },
      { key: 'writingApp', value: 'Lavf60.3.100' },
    ]);
    const [video, audio] = info.tracks;
    expect(video).toMatchObject({
      id: 1,
      kind: 'video',
      codec: { id: 'V_VP9', family: 'vp9', string: 'vp09.00.31.08' },
      width: 1280,
      height: 720,
      displayWidth: 1280,
      rotation: 0,
      isDefault: true,
    });
    expect(video?.frameRate).toBeCloseTo(30, 4);
    expect(audio).toMatchObject({
      kind: 'audio',
      codec: { family: 'opus', string: 'opus' },
      sampleRate: 48000,
      channels: 2,
      language: 'spa',
      name: 'Español — comentario 🎙',
      isDefault: false,
    });
    expect(info.warnings).toEqual([]);
    expect(playbackType(info)).toBe('video/webm; codecs="vp09.00.31.08, opus"');
  });

  it('asks about every track or none: VP9 without CodecPrivate, audio with no codec string', async () => {
    const vp9 = (codecId: string) =>
      el(
        EBML.tracks,
        trackEntry(
          elUint(EBML.trackNumber, 1),
          elUint(EBML.trackType, 1),
          elString(EBML.codecId, 'V_VP9'),
        ),
        trackEntry(
          elUint(EBML.trackNumber, 2),
          elUint(EBML.trackType, 2),
          elString(EBML.codecId, codecId),
        ),
      );
    const webm = (codecId: string) =>
      read(concat(ebmlHeader('webm'), el(EBML.segment, webmInfo(), vp9(codecId), CLUSTER)));
    expect(playbackType(await webm('A_OPUS'))).toBe('video/webm; codecs="vp9, opus"');
    expect((await webm('A_OPUS')).tracks[0]?.codec.string).toBeNull();
    expect(playbackType(await webm('A_TRUEHD'))).toBeNull();
  });

  it('says when a browser recording has no duration (unknown sizes everywhere)', async () => {
    const file = concat(
      ebmlHeader('webm'),
      elUnknown(
        EBML.segment,
        webmInfo(false),
        webmTracks(),
        elUnknown(EBML.cluster, elUint(EBML.timecode, 0), zeros(200)),
      ),
    );
    const info = await read(file);
    expect(info.durationSeconds).toBeNull();
    expect(info.overallBitRate).toBeNull();
    expect(info.warnings).toContain('duration-missing');
    expect(info.tracks).toHaveLength(2);
  });

  it('follows the SeekHead to Info and Tracks written after the media', async () => {
    const cluster = el(EBML.cluster, elUint(EBML.timecode, 0), zeros(5000));
    const info = webmInfo();
    const tracks = webmTracks();
    const seekHead = (infoAt: number, tracksAt: number) =>
      el(
        EBML.seekHead,
        el(EBML.seek, el(EBML.seekId, be(EBML.info, 4)), el(EBML.seekPosition, be(infoAt, 4))),
        el(EBML.seek, el(EBML.seekId, be(EBML.tracks, 4)), el(EBML.seekPosition, be(tracksAt, 4))),
      );
    const headLength = seekHead(0, 0).length;
    const infoAt = headLength + cluster.length;
    const body = concat(seekHead(infoAt, infoAt + info.length), cluster, info, tracks);
    const file = concat(ebmlHeader('matroska'), el(EBML.segment, body));
    const result = await read(file);
    expect(result.container).toBe('matroska');
    expect(result.durationSeconds).toBeCloseTo(12.345, 9);
    expect(result.tracks.map((t) => t.kind)).toEqual(['video', 'audio']);
  });

  it('reads H.264 and AAC configuration from CodecPrivate, and track statistics from Tags', async () => {
    const tracks = el(
      EBML.tracks,
      trackEntry(
        elUint(EBML.trackNumber, 1),
        elUint(EBML.trackUid, 99),
        elUint(EBML.trackType, 1),
        elString(EBML.codecId, 'V_MPEG4/ISO/AVC'),
        el(EBML.codecPrivate, bytes(1, 0x64, 0, 0x1f, 0xff)),
        el(
          EBML.video,
          elUint(EBML.pixelWidth, 1440),
          elUint(EBML.pixelHeight, 1080),
          elUint(EBML.displayWidth, 1920),
          elUint(EBML.displayHeight, 1080),
          el(EBML.colour, elUint(EBML.transfer, 18)),
        ),
      ),
      trackEntry(
        elUint(EBML.trackNumber, 2),
        elUint(EBML.trackUid, 100),
        elUint(EBML.trackType, 2),
        elString(EBML.codecId, 'A_AAC'),
        el(EBML.codecPrivate, ASC_LC_48K_STEREO),
        el(
          EBML.audio,
          elFloat(EBML.samplingFrequency, 48000, 4),
          elUint(EBML.channels, 2),
          elUint(EBML.bitDepth, 16),
        ),
      ),
      trackEntry(
        elUint(EBML.trackNumber, 3),
        elUint(EBML.trackType, 0x11),
        elString(EBML.codecId, 'S_TEXT/UTF8'),
      ),
    );
    const simple = (name: string, value: string) =>
      el(EBML.simpleTag, elString(EBML.tagName, name), elString(EBML.tagString, value));
    const tags = el(
      EBML.tags,
      el(EBML.tag, el(EBML.targets), simple('TITLE', 'Holiday'), simple('ENCODER', 'HandBrake')),
      el(
        EBML.tag,
        el(EBML.targets, elUint(EBML.tagTrackUid, 99)),
        simple('BPS', '4000000'),
        simple('NUMBER_OF_FRAMES', '1500'),
        simple('DURATION', '00:01:00.000000000'),
      ),
    );
    const file = concat(
      ebmlHeader('matroska'),
      el(EBML.segment, el(EBML.info, elFloat(EBML.duration, 60000)), tracks, tags, CLUSTER),
    );
    const info = await read(file);
    const [video, audio, subs] = info.tracks;
    expect(video).toMatchObject({
      codec: { family: 'h264', string: 'avc1.64001F', profile: 100, level: 31 },
      width: 1440,
      displayWidth: 1920,
      hdr: 'hlg',
      bitRate: 4_000_000,
      frameCount: 1500,
      durationSeconds: 60,
      frameRate: 25,
    });
    expect(presentedSize(video!)).toEqual({ width: 1920, height: 1080 });
    expect(audio).toMatchObject({
      codec: { family: 'aac', string: 'mp4a.40.2' },
      sampleRate: 48000,
      bitDepth: 16,
    });
    expect(subs).toMatchObject({ kind: 'subtitle', codec: { family: 'srt', string: null } });
    expect(info.tags).toEqual([
      { key: 'title', value: 'Holiday' },
      { key: 'encoder', value: 'HandBrake' },
    ]);
  });

  it('marks an encrypted Matroska track', async () => {
    const tracks = el(
      EBML.tracks,
      trackEntry(
        elUint(EBML.trackType, 1),
        elString(EBML.codecId, 'V_VP8'),
        el(
          EBML.contentEncodings,
          el(EBML.contentEncoding, el(EBML.contentEncryption, elUint(0x47e1, 5))),
        ),
      ),
    );
    const info = await read(concat(ebmlHeader('webm'), el(EBML.segment, tracks)));
    expect(info.tracks[0]?.codec).toMatchObject({ family: 'vp8', string: 'vp8', encrypted: true });
    expect(info.warnings).toEqual(expect.arrayContaining(['encrypted', 'duration-missing']));
  });

  it('reads what it can of a file cut short inside the tracks', async () => {
    const full = concat(ebmlHeader('webm'), el(EBML.segment, webmInfo(), webmTracks()));
    const info = await read(full.subarray(0, full.length - 40));
    expect(info.warnings).toContain('truncated');
    expect(info.durationSeconds).toBeCloseTo(12.345, 9);
    expect(info.tracks[0]?.codec.family).toBe('vp9');
  });

  it('refuses a file cut short inside the EBML header', async () => {
    const error = await rejection(read(ebmlHeader('webm').subarray(0, 10)));
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.damaged);
  });

  it('refuses a segment holding neither info nor tracks', async () => {
    const error = await rejection(read(concat(ebmlHeader('webm'), el(EBML.segment, CLUSTER))));
    expect(error.message).toBe(s.damaged);
  });

  it('skips Void elements before the Segment', async () => {
    const file = concat(
      ebmlHeader('webm'),
      el(EBML.void, zeros(20)),
      el(EBML.segment, webmInfo(), webmTracks()),
    );
    expect((await read(file)).tracks).toHaveLength(2);
  });

  it('decodes EBML variable-length sizes', () => {
    expect(readVint(bytes(0x81), 0)).toEqual({ length: 1, value: 1, unknown: false });
    expect(readVint(bytes(0x40, 0x02), 0)).toEqual({ length: 2, value: 2, unknown: false });
    expect(readVint(bytes(0x10, 0, 0, 0xff), 0)).toEqual({ length: 4, value: 255, unknown: false });
    expect(readVint(bytes(0xff), 0)?.unknown).toBe(true);
    expect(readVint(bytes(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff), 0)?.unknown).toBe(true);
    expect(readVint(bytes(0x00, 0x81), 0)).toBeNull();
    expect(readVint(bytes(0x40), 0)).toBeNull();
  });

  it('parses track DURATION tags', () => {
    expect(parseTagDuration('00:01:02.500000000')).toBe(62.5);
    expect(parseTagDuration('01:00:00')).toBe(3600);
    expect(parseTagDuration('soon')).toBeNull();
  });
});

describe('signatures, locations and helpers', () => {
  it('recognises AVI, MPEG-PS, MPEG-TS, M2TS and Ogg by signature only', async () => {
    const ts = new Uint8Array(188 * 3);
    for (let i = 0; i < 3; i++) ts[i * 188] = 0x47;
    const m2ts = new Uint8Array(192 * 3);
    for (let i = 0; i < 3; i++) m2ts[i * 192 + 4] = 0x47;
    const cases: [Uint8Array, MediaInfo['container']][] = [
      [concat(ascii('RIFF'), be(100, 4), ascii('AVI LIST'), zeros(100)), 'avi'],
      [concat(bytes(0, 0, 1, 0xba), zeros(100)), 'mpeg-ps'],
      [ts, 'mpeg-ts'],
      [m2ts, 'mpeg-ts'],
      [concat(ascii('OggS'), zeros(60)), 'ogg'],
    ];
    for (const [file, kind] of cases) {
      const info = await read(file);
      expect(info).toMatchObject({
        container: kind,
        family: 'signature-only',
        tracks: [],
        fileSize: file.length,
      });
    }
  });

  it('refuses an empty file and a file it does not know', async () => {
    expect((await rejection(read(new Uint8Array(0)))).message).toBe(s.empty);
    expect((await rejection(read(utf8('just some text, not a video')))).message).toBe(
      s.unsupported,
    );
    expect(sniffContainer(bytes(0x47))).toBeNull();
  });

  it('parses ISO 6709 points in decimal and in degrees and minutes', () => {
    expect(parseIso6709('+37.7749-122.4194+010.000/')).toEqual({
      latitude: 37.7749,
      longitude: -122.4194,
      altitude: 10,
      raw: '+37.7749-122.4194+010.000/',
    });
    const dm = parseIso6709('+4041.364-07402.682/');
    expect(dm?.latitude).toBeCloseTo(40.6894, 4);
    expect(dm?.longitude).toBeCloseTo(-74.0447, 4);
    const dms = parseIso6709('+404122-0740241/');
    expect(dms?.latitude).toBeCloseTo(40 + 41 / 60 + 22 / 3600, 9);
    expect(parseIso6709('+95.0+010.0/')).toBeNull();
    expect(parseIso6709('+40.0')).toBeNull();
    expect(parseIso6709('+4075.0-07402.682/')).toBeNull();
    expect(parseIso6709('hello')).toBeNull();
    expect(parseIso6709('')).toBeNull();
  });

  it('has no playback type for a signature-only file', async () => {
    const info = await read(concat(ascii('RIFF'), be(100, 4), ascii('AVI '), zeros(20)));
    expect(playbackType(info)).toBeNull();
  });
});
