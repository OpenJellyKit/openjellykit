import { describe, expect, it } from 'vitest';
import { encodeWav } from '@/engines/audio-buffer';
import { extended80, mpegFrame } from './container';
import {
  inspectorReadout,
  measureLevels,
  memorySource,
  readContainer,
  waveformPath,
  type ContainerInfo,
} from './logic';

/* Builders for real file layouts --------------------------------------------- */

const ascii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const utf8 = (text: string) => new TextEncoder().encode(text);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const be32 = (value: number) =>
  Uint8Array.of(value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255);
const le32 = (value: number) =>
  Uint8Array.of(value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24);
const be16 = (value: number) => Uint8Array.of((value >> 8) & 255, value & 255);
const le16 = (value: number) => Uint8Array.of(value & 255, (value >> 8) & 255);
const synchsafe = (value: number) =>
  Uint8Array.of((value >> 21) & 127, (value >> 14) & 127, (value >> 7) & 127, value & 127);
const utf16 = (text: string) => {
  const out = new Uint8Array(2 + text.length * 2);
  out.set([0xff, 0xfe]);
  for (let index = 0; index < text.length; index += 1) {
    out[2 + index * 2] = text.charCodeAt(index) & 255;
    out[3 + index * 2] = text.charCodeAt(index) >> 8;
  }
  return out;
};

const read = (bytes: Uint8Array) => readContainer(memorySource(bytes));
const tag = (info: ContainerInfo, id: string) => info.tags.find((entry) => entry.id === id)?.value;

function riffChunk(id: string, body: Uint8Array): Uint8Array {
  return join(
    ascii(id),
    le32(body.length),
    body,
    body.length & 1 ? new Uint8Array(1) : new Uint8Array(0),
  );
}

function id3v23(frames: [string, Uint8Array][], flags = 0): Uint8Array {
  const body = join(
    ...frames.map(([id, data]) => join(ascii(id), be32(data.length), new Uint8Array(2), data)),
  );
  return join(ascii('ID3'), Uint8Array.of(3, 0, flags), synchsafe(body.length), body);
}

/** MPEG-1 Layer III, 128 kbps, 44.1 kHz, stereo: 417 bytes a frame. */
function mp3Frames(count: number, first?: Uint8Array): Uint8Array {
  const frame = () => {
    const bytes = new Uint8Array(417);
    bytes.set([0xff, 0xfb, 0x90, 0x00]);
    return bytes;
  };
  const frames = Array.from({ length: count }, frame);
  if (first && frames[0]) frames[0].set(first, 4 + 32);
  return join(...frames);
}

function oggPage(
  serial: number,
  granulePosition: number,
  packets: Uint8Array[],
  type = 0,
): Uint8Array {
  const lacing: number[] = [];
  for (const packet of packets) {
    let left = packet.length;
    while (left >= 255) {
      lacing.push(255);
      left -= 255;
    }
    lacing.push(left);
  }
  const granuleBytes = new Uint8Array(8);
  new DataView(granuleBytes.buffer).setBigInt64(0, BigInt(granulePosition), true);
  return join(
    ascii('OggS'),
    Uint8Array.of(0, type),
    granuleBytes,
    le32(serial),
    le32(0),
    le32(0),
    Uint8Array.of(lacing.length),
    Uint8Array.from(lacing),
    ...packets,
  );
}

function vorbisComment(vendor: string, entries: string[]): Uint8Array {
  return join(
    le32(utf8(vendor).length),
    utf8(vendor),
    le32(entries.length),
    ...entries.map((entry) => join(le32(utf8(entry).length), utf8(entry))),
  );
}

function box(type: string, ...children: Uint8Array[]): Uint8Array {
  const body = join(...children);
  return join(be32(body.length + 8), ascii(type), body);
}
const fullBox = (type: string, ...children: Uint8Array[]) =>
  box(type, new Uint8Array(4), ...children);

/* Containers ---------------------------------------------------------------- */

describe('readContainer: WAV', () => {
  it('reads PCM details, length, bitrate and INFO tags', async () => {
    const wav = encodeWav([new Float32Array(44_100), new Float32Array(44_100)], 44_100, {
      bitDepth: '16',
    });
    const info = join(
      ascii('INFO'),
      riffChunk('INAM', ascii('Field recording\0')),
      riffChunk('IART', ascii('Café Ensemble\0')),
    );
    const withList = join(wav.subarray(0, 12), riffChunk('LIST', info), wav.subarray(12));
    const result = await read(withList);
    expect(result).toMatchObject({
      format: 'wav',
      codec: 'PCM',
      sampleKind: 'integer',
      sampleRate: 44_100,
      channels: 2,
      bitsPerSample: 16,
      duration: 1,
      bitrate: 1_411_200,
      bitrateMode: 'constant',
    });
    expect(tag(result, 'title')).toBe('Field recording');
    // INFO text is Latin-1 by convention; the test writes é as the single byte 0xE9.
    expect(tag(result, 'artist')).toBe('Café Ensemble');
  });

  it('names float samples and other codecs', async () => {
    const float = await read(encodeWav([new Float32Array(8000)], 8000, { bitDepth: '32f' }));
    expect(float).toMatchObject({
      codec: 'PCM',
      sampleKind: 'float',
      bitsPerSample: 32,
      duration: 1,
    });
    const fmt = join(le16(7), le16(1), le32(8000), le32(8000), le16(1), le16(8));
    const mulaw = await read(
      join(
        ascii('RIFF'),
        le32(0),
        ascii('WAVE'),
        riffChunk('fmt ', fmt),
        riffChunk('data', new Uint8Array(4000)),
      ),
    );
    expect(mulaw).toMatchObject({ codec: 'μ-law', duration: 0.5, bitrate: 64_000 });
  });

  it('trusts the file’s length over a data size that runs past it', async () => {
    const wav = encodeWav([new Float32Array(8000)], 8000, { bitDepth: '16' });
    const lying = wav.slice();
    new DataView(lying.buffer).setUint32(40, 0xffff_fff0, true);
    expect((await read(lying)).duration).toBeCloseTo(1, 6);
  });
});

describe('readContainer: MP3 and ID3', () => {
  it('reads ID3v2.3 text in Latin-1 and UTF-16, comments and cover art', async () => {
    const tagBytes = id3v23([
      ['TIT2', join(Uint8Array.of(1), utf16('Ünïcode ☃ title'))],
      ['TPE1', join(Uint8Array.of(0), ascii('Plain Artist'))],
      ['TCON', join(Uint8Array.of(0), ascii('(17)Rock'))],
      ['TRCK', join(Uint8Array.of(0), ascii('3/12'))],
      ['COMM', join(Uint8Array.of(0), ascii('eng'), Uint8Array.of(0), ascii('Nice one'))],
      [
        'APIC',
        join(Uint8Array.of(0), ascii('image/png'), Uint8Array.of(0, 3, 0), new Uint8Array(1234)),
      ],
    ]);
    const result = await read(join(tagBytes, mp3Frames(20)));
    expect(result.format).toBe('mp3');
    expect(tag(result, 'title')).toBe('Ünïcode ☃ title');
    expect(tag(result, 'artist')).toBe('Plain Artist');
    expect(tag(result, 'genre')).toBe('Rock');
    expect(tag(result, 'track')).toBe('3/12');
    expect(tag(result, 'comment')).toBe('Nice one');
    expect(result.pictures).toEqual([{ mime: 'image/png', bytes: 1234 }]);
  });

  it('works out a constant-bitrate file’s length from its size', async () => {
    const result = await read(mp3Frames(100));
    expect(result).toMatchObject({
      codec: 'MPEG-1 Layer III',
      sampleRate: 44_100,
      channels: 2,
      bitrate: 128_000,
      bitrateMode: 'constant',
    });
    expect(result.duration).toBeCloseTo((41_700 * 8) / 128_000, 6);
  });

  it('reads a Xing header’s frame count and the LAME encoder name', async () => {
    const xing = join(ascii('Xing'), be32(3), be32(1000), be32(500_000), ascii('LAME3.100'));
    const result = await read(mp3Frames(5, xing));
    expect(result.bitrateMode).toBe('variable');
    expect(result.duration).toBeCloseTo((1000 * 1152) / 44_100, 6);
    expect(result.bitrate).toBe(Math.round((500_000 * 8) / ((1000 * 1152) / 44_100)));
    expect(result.encoder).toBe('LAME3.100');
  });

  it('reads ID3v2.4 UTF-8 frames with several values, and falls back to ID3v1', async () => {
    const frame = join(Uint8Array.of(3), utf8('Ана\0Björk'));
    const body = join(ascii('TPE1'), synchsafe(frame.length), new Uint8Array(2), frame);
    const v24 = join(ascii('ID3'), Uint8Array.of(4, 0, 0), synchsafe(body.length), body);
    expect(tag(await read(join(v24, mp3Frames(3))), 'artist')).toBe('Ана / Björk');

    const v1 = new Uint8Array(128);
    v1.set(ascii('TAG'));
    v1.set(ascii('Old Title'), 3);
    v1.set(ascii('1999'), 93);
    v1[126] = 7;
    const old = await read(join(mp3Frames(3), v1));
    expect(tag(old, 'title')).toBe('Old Title');
    expect(tag(old, 'date')).toBe('1999');
    expect(tag(old, 'track')).toBe('7');
  });

  it('decodes MPEG frame headers', () => {
    expect(mpegFrame(Uint8Array.of(0xff, 0xfb, 0x90, 0x00), 0)).toMatchObject({
      version: '1',
      layer: 3,
      bitrate: 128_000,
      sampleRate: 44_100,
      length: 417,
    });
    // MPEG-2 Layer III, 64 kbps, 22.05 kHz, mono.
    expect(mpegFrame(Uint8Array.of(0xff, 0xf3, 0x80, 0xc0), 0)).toMatchObject({
      version: '2',
      layer: 3,
      bitrate: 64_000,
      sampleRate: 22_050,
      channels: 1,
      samplesPerFrame: 576,
    });
    expect(mpegFrame(Uint8Array.of(0xff, 0xfb, 0xf0, 0), 0)).toBeNull();
    expect(mpegFrame(Uint8Array.of(0xff, 0xeb, 0x90, 0), 0)).toBeNull();
  });
});

describe('readContainer: FLAC, Ogg, MP4, AIFF and others', () => {
  it('reads FLAC stream info and Vorbis comments', async () => {
    const streamInfo = new Uint8Array(34);
    // 48,000 Hz, 2 channels, 24 bits, 96,000 samples.
    streamInfo.set([0x0b, 0xb8, 0x03, 0x70, 0x00, 0x01, 0x77, 0x00], 10);
    const comments = vorbisComment('reference libFLAC 1.4.3', [
      'TITLE=Nocturne',
      'artist=Zoë',
      'TRACKNUMBER=2',
    ]);
    const flac = join(
      ascii('fLaC'),
      Uint8Array.of(0, 0, 0, 34),
      streamInfo,
      Uint8Array.of(0x84, 0, (comments.length >> 8) & 255, comments.length & 255),
      comments,
      new Uint8Array(1000),
    );
    const result = await read(flac);
    expect(result).toMatchObject({
      format: 'flac',
      codec: 'FLAC',
      sampleRate: 48_000,
      channels: 2,
      bitsPerSample: 24,
      duration: 2,
      encoder: 'reference libFLAC 1.4.3',
    });
    expect(tag(result, 'title')).toBe('Nocturne');
    expect(tag(result, 'artist')).toBe('Zoë');
  });

  it('reads Ogg Opus headers, tags and length from the last page', async () => {
    const head = join(
      ascii('OpusHead'),
      Uint8Array.of(1, 2),
      le16(312),
      le32(44_100),
      le16(0),
      Uint8Array.of(0),
    );
    const tags = join(ascii('OpusTags'), vorbisComment('libopus 1.4', ['TITLE=Ogg 🎵']));
    const file = join(
      oggPage(77, 0, [head], 2),
      oggPage(77, 0, [tags]),
      oggPage(77, 48_000 * 3 + 312, [new Uint8Array(500)], 4),
    );
    const result = await read(file);
    expect(result).toMatchObject({ format: 'ogg', codec: 'Opus', channels: 2, sampleRate: 48_000 });
    expect(result.duration).toBeCloseTo(3, 9);
    expect(tag(result, 'title')).toBe('Ogg 🎵');
  });

  it('reads Ogg Vorbis, with a comment packet spread over two pages', async () => {
    const id = join(
      Uint8Array.of(1),
      ascii('vorbis'),
      le32(0),
      Uint8Array.of(1),
      le32(22_050),
      le32(0),
      le32(96_000),
      le32(0),
      Uint8Array.of(0xb8, 1),
    );
    const long = 'x'.repeat(900);
    const comments = join(
      Uint8Array.of(3),
      ascii('vorbis'),
      vorbisComment('Xiph', [`COMMENT=${long}`, 'GENRE=Ambient']),
      Uint8Array.of(1),
    );
    const lacing = [255, 255, 255];
    const first = join(
      ascii('OggS'),
      Uint8Array.of(0, 0),
      new Uint8Array(8),
      le32(5),
      le32(1),
      le32(0),
      Uint8Array.of(lacing.length),
      Uint8Array.from(lacing),
      comments.subarray(0, 765),
    );
    const rest = comments.subarray(765);
    const second = join(
      ascii('OggS'),
      Uint8Array.of(0, 1),
      new Uint8Array(8),
      le32(5),
      le32(2),
      le32(0),
      Uint8Array.of(1),
      Uint8Array.of(rest.length),
      rest,
    );
    const result = await read(
      join(oggPage(5, 0, [id], 2), first, second, oggPage(5, 44_100, [new Uint8Array(10)], 4)),
    );
    expect(result).toMatchObject({
      codec: 'Vorbis',
      sampleRate: 22_050,
      channels: 1,
      bitrate: 96_000,
      duration: 2,
    });
    expect(tag(result, 'genre')).toBe('Ambient');
    expect(tag(result, 'comment')).toHaveLength(501);
  });

  it('reads an M4A’s codec, length and iTunes tags', async () => {
    const esds = fullBox(
      'esds',
      Uint8Array.of(3, 25, 0, 1, 0),
      Uint8Array.of(4, 17, 0x40, 0x15, 0, 0, 0),
      be32(256_000),
      be32(192_000),
      Uint8Array.of(5, 2, 0x12, 0x10),
    );
    const mp4a = box(
      'mp4a',
      new Uint8Array(6),
      be16(1),
      new Uint8Array(8),
      be16(2),
      be16(16),
      new Uint8Array(4),
      be32(44_100 * 65_536),
      esds,
    );
    const stsd = fullBox('stsd', be32(1), mp4a);
    const trak = box(
      'trak',
      box(
        'mdia',
        fullBox('mdhd', be32(0), be32(0), be32(44_100), be32(44_100 * 4)),
        fullBox('hdlr', be32(0), ascii('soun'), new Uint8Array(12)),
        box('minf', box('stbl', stsd)),
      ),
    );
    const data = (text: string) => box('data', be32(1), be32(0), utf8(text));
    const ilst = box(
      'ilst',
      box('©nam', data('Café Song')),
      box('trkn', box('data', be32(0), be32(0), Uint8Array.of(0, 0, 0, 4, 0, 10, 0, 0))),
      box('covr', box('data', be32(13), be32(0), new Uint8Array(300))),
    );
    const udta = box(
      'udta',
      fullBox('meta', fullBox('hdlr', be32(0), ascii('mdir'), new Uint8Array(12)), ilst),
    );
    const moov = box('moov', fullBox('mvhd', be32(0), be32(0), be32(1000), be32(4000)), trak, udta);
    const file = join(box('ftyp', ascii('M4A '), be32(0)), moov, box('mdat', new Uint8Array(2000)));
    const result = await read(file);
    expect(result).toMatchObject({
      format: 'mp4',
      variant: 'M4A',
      codec: 'AAC LC',
      sampleRate: 44_100,
      channels: 2,
      duration: 4,
      bitrate: 192_000,
    });
    expect(result.bitsPerSample).toBeUndefined();
    expect(tag(result, 'title')).toBe('Café Song');
    expect(tag(result, 'track')).toBe('4/10');
    expect(result.pictures).toEqual([{ mime: 'image/jpeg', bytes: 300 }]);
  });

  it('reads AIFF, including its 80-bit sample rate', async () => {
    const rate = Uint8Array.of(0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0);
    expect(extended80(rate, 0)).toBe(44_100);
    const comm = join(be16(2), be32(88_200), be16(16), rate);
    const name = ascii('Take 3');
    const file = join(
      ascii('FORM'),
      be32(0),
      ascii('AIFF'),
      ascii('COMM'),
      be32(comm.length),
      comm,
      ascii('NAME'),
      be32(name.length),
      name,
      ascii('SSND'),
      be32(8),
      new Uint8Array(8),
    );
    const result = await read(file);
    expect(result).toMatchObject({
      format: 'aiff',
      codec: 'PCM',
      sampleRate: 44_100,
      channels: 2,
      bitsPerSample: 16,
      duration: 2,
    });
    expect(tag(result, 'title')).toBe('Take 3');
  });

  it('recognises ADTS AAC and Matroska', async () => {
    const adts = await read(Uint8Array.of(0xff, 0xf1, 0x50, 0x80, 0, 0x1f, 0xfc));
    expect(adts).toMatchObject({ format: 'aac', codec: 'AAC LC', sampleRate: 44_100, channels: 2 });
    const webm = await read(join(Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3), ascii('....webm')));
    expect(webm).toMatchObject({ format: 'matroska', variant: 'webm' });
  });
});

describe('readContainer: hostile and broken files', () => {
  it('gives up quietly on what it does not know', async () => {
    expect(await read(new Uint8Array(0))).toEqual({ format: 'unknown', tags: [], pictures: [] });
    expect((await read(utf8('just some text, not audio at all'))).format).toBe('unknown');
    const random = Uint8Array.from({ length: 4096 }, (_, index) => (index * 7919) % 251);
    expect((await read(random)).format).toBe('unknown');
  });

  it('survives sizes that lie', async () => {
    const hugeId3 = join(
      ascii('ID3'),
      Uint8Array.of(3, 0, 0),
      Uint8Array.of(127, 127, 127, 127),
      ascii('TIT2'),
    );
    await expect(read(hugeId3)).resolves.toBeDefined();
    const zeroBoxes = join(
      box('ftyp', ascii('isom')),
      be32(0),
      ascii('moov'),
      be32(3),
      ascii('trak'),
    );
    await expect(read(zeroBoxes)).resolves.toMatchObject({ format: 'mp4' });
    const loopingRiff = join(
      ascii('RIFF'),
      le32(4),
      ascii('WAVE'),
      ascii('junk'),
      le32(0xffff_fff0),
    );
    await expect(read(loopingRiff)).resolves.toMatchObject({ format: 'wav' });
    const truncatedFlac = join(ascii('fLaC'), Uint8Array.of(0, 0, 0, 34), new Uint8Array(5));
    await expect(read(truncatedFlac)).resolves.toMatchObject({ format: 'flac' });
  });

  it('caps the number and length of tags', async () => {
    const entries = Array.from({ length: 110 }, (_, index) => `KEY${index}=${'v'.repeat(520)}`);
    const comments = vorbisComment('x', entries);
    const head = join(
      ascii('OpusHead'),
      Uint8Array.of(1, 1),
      le16(0),
      le32(48_000),
      le16(0),
      Uint8Array.of(0),
    );
    const result = await read(
      join(oggPage(1, 0, [head], 2), oggPage(1, 0, [join(ascii('OpusTags'), comments)])),
    );
    expect(result.tags.length).toBe(100);
    expect([...(result.tags[0]?.value ?? '')].length).toBe(501);
    // An unknown key keeps its own name; __proto__ is just another name.
    const proto = await read(
      join(
        oggPage(2, 0, [head], 2),
        oggPage(2, 0, [join(ascii('OpusTags'), vorbisComment('x', ['__proto__=polluted']))]),
      ),
    );
    expect(proto.tags).toEqual([{ id: null, name: '__PROTO__', value: 'polluted' }]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

/* Levels and readout ---------------------------------------------------------- */

describe('measureLevels and waveformPath', () => {
  it('measures peak, RMS and full-scale samples', () => {
    const channel = Float32Array.from(
      { length: 48_000 },
      (_, index) => Math.sin((2 * Math.PI * 1000 * index) / 48_000) * 0.5,
    );
    channel[10] = 1;
    channel[11] = -1;
    const levels = measureLevels({
      sampleRate: 48_000,
      channels: [channel, new Float32Array(48_000)],
    });
    expect(levels.peak).toBe(1);
    expect(levels.fullScale).toBe(2);
    expect(levels.rms).toBeCloseTo(0.25, 3);
    expect(levels.seconds).toBe(1);
    expect(levels.peaks.max.length).toBe(600);
  });

  it('outlines the waveform and keeps silence visible', () => {
    const levels = measureLevels({ sampleRate: 8000, channels: [new Float32Array(8000)] });
    const path = waveformPath(levels.peaks, 600, 120);
    expect(path.startsWith('M0.5,59.5L')).toBe(true);
    expect(path).toContain('L599.5,60.5');
    expect(path.endsWith('Z')).toBe(true);
    expect(
      waveformPath(
        { min: new Float32Array(0), max: new Float32Array(0), rms: new Float32Array(0) },
        10,
        10,
      ),
    ).toBe('');
  });
});

describe('inspectorReadout', () => {
  const mp3: ContainerInfo = {
    format: 'mp3',
    codec: 'MPEG-1 Layer III',
    sampleRate: 44_100,
    channels: 2,
    duration: 205.5,
    bitrate: 320_000,
    bitrateMode: 'constant',
    encoder: 'LAME3.100',
    tags: [
      { id: 'title', name: 'TIT2', value: 'Song' },
      { id: null, name: 'TBPM', value: '120' },
    ],
    pictures: [{ mime: 'image/jpeg', bytes: 51_200 }],
  };

  it('leads with the format, codec and length, then the figures', () => {
    const readout = inspectorReadout(8_222_000, mp3, null, false);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'MP3 with MPEG-1 Layer III, 3:25' });
    expect(readout.sections[0]).toMatchObject({
      kind: 'stats',
      stats: [
        { label: 'Length', value: '3:25', hint: '205.5 seconds' },
        { label: 'Sample rate', value: '44,100 Hz' },
        { label: 'Channels', value: 'Stereo' },
        { label: 'Bitrate', value: '320 kbps' },
      ],
    });
    const tags = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'Tags',
    );
    expect(tags).toMatchObject({
      rows: [
        { label: 'Title', value: 'Song' },
        { label: 'TBPM', value: '120' },
      ],
    });
    const file = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'File',
    );
    expect(file?.kind === 'rows' && file.rows.map((row) => row.value)).toContain('JPEG, 50 KB');
  });

  it('adds measured levels, warning about full-scale samples', () => {
    const levels = {
      ...measureLevels({ sampleRate: 48_000, channels: [Float32Array.of(1, 0.5, -0.5, 0)] }),
    };
    const readout = inspectorReadout(100, mp3, levels, false);
    const section = readout.sections.find(
      (entry) => entry.kind === 'rows' && entry.title === 'Levels',
    );
    expect(section).toMatchObject({
      rows: [
        { label: 'Peak', value: '0 dBFS' },
        { label: 'Loudness (RMS)', value: '-4.3 dBFS' },
        { label: 'Samples at full scale', value: '1', tone: 'warn' },
      ],
    });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The browser decoded this file at 48,000 Hz; the levels are measured at that rate.',
    });
  });

  it('falls back to measured figures, and says when nothing could be read', () => {
    const unknown: ContainerInfo = { format: 'unknown', tags: [], pictures: [] };
    const levels = measureLevels({ sampleRate: 22_050, channels: [new Float32Array(22_050)] });
    const decoded = inspectorReadout(10, unknown, levels, false);
    expect(decoded.summary?.text).toBe('Not recognised, 0:01');
    expect(decoded.sections[0]).toMatchObject({
      stats: [{ value: '0:01' }, { value: '22,050 Hz' }, { value: 'Mono' }, { value: '–' }],
    });
    const levelsRows = decoded.sections.find(
      (entry) => entry.kind === 'rows' && entry.title === 'Levels',
    );
    expect(levelsRows).toMatchObject({
      rows: [{ value: 'Silent' }, { value: 'Silent' }, { value: '0' }],
    });
    expect(inspectorReadout(10, unknown, null, true).summary?.tone).toBe('danger');
    const failed = inspectorReadout(10, mp3, null, true);
    expect(failed.sections.at(-1)).toMatchObject({ kind: 'note', tone: 'warn' });
  });
});

describe('readContainer: corrupted and truncated files', () => {
  // Seeded, so a failure can be reproduced.
  const random = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) >>> 0;
    return seed >>> 24;
  };

  it('never throws, hangs or reports NaN for any cut or corruption', async () => {
    const wav = encodeWav([new Float32Array(400)], 8000, { bitDepth: '16' });
    const mp3 = join(id3v23([['TIT2', join(Uint8Array.of(0), ascii('Title'))]]), mp3Frames(4));
    const next = random(7);
    for (const sample of [wav, mp3]) {
      for (let cut = 0; cut <= sample.length; cut += 7) {
        await expect(read(sample.subarray(0, cut))).resolves.toBeDefined();
      }
      for (let round = 0; round < 200; round += 1) {
        const copy = sample.slice();
        for (let flip = 0; flip < 8; flip += 1) {
          copy[(next() * 997 + next()) % copy.length] = next();
        }
        const info = await read(copy);
        for (const value of [info.duration, info.bitrate, info.sampleRate]) {
          if (value !== undefined) expect(Number.isNaN(value)).toBe(false);
        }
      }
    }
    for (const magic of [
      'fLaC',
      'OggS',
      'FORM\0\0\0\0AIFF',
      'RIFF\0\0\0\0WAVE',
      '\0\0\0\x18ftyp',
    ]) {
      for (let round = 0; round < 100; round += 1) {
        const info = await read(join(ascii(magic), Uint8Array.from({ length: 2048 }, next)));
        for (const value of [info.duration, info.bitrate, info.sampleRate]) {
          if (value !== undefined) expect(Number.isNaN(value)).toBe(false);
        }
      }
    }
  });
});
