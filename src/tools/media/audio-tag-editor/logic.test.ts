import { parseBuffer } from 'music-metadata';
import { describe, expect, it } from 'vitest';
import { isToolError } from '@/lib/errors';
import { MAX_FRAMES, convertFrame, readFrames } from './id3';
import {
  EMPTY_FIELDS,
  MAX_COVER_BYTES,
  buildTag,
  checkFields,
  endTagNotice,
  frameLabel,
  lostLine,
  openMp3,
  readCover,
  saveMp3,
  silentMp3,
  streamLine,
  type TagFields,
} from './logic';
import { readFrameHeader } from './mpeg';

/* ------------------------------------------------------------ helpers */

const enc = new TextEncoder();
const latin1 = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const utf16 = (text: string) => {
  const out = [0xff, 0xfe];
  for (let i = 0; i < text.length; i++)
    out.push(text.charCodeAt(i) & 0xff, text.charCodeAt(i) >> 8);
  return out;
};
const utf16be = (text: string) => {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++)
    out.push(text.charCodeAt(i) >> 8, text.charCodeAt(i) & 0xff);
  return out;
};
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const safe = (n: number) => [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127];

function frame23(id: string, body: number[], status = 0, format = 0): number[] {
  return [...latin1(id), ...be32(body.length), status, format, ...body];
}
function frame24(id: string, body: number[], status = 0, format = 0): number[] {
  return [...latin1(id), ...safe(body.length), status, format, ...body];
}
function frame22(id: string, body: number[]): number[] {
  const n = body.length;
  return [...latin1(id), (n >> 16) & 255, (n >> 8) & 255, n & 255, ...body];
}
function tag(version: number, frames: number[][], flags = 0, padding = 16): Uint8Array {
  const body = [...frames.flat(), ...new Array<number>(padding).fill(0)];
  return Uint8Array.from([0x49, 0x44, 0x33, version, 0, flags, ...safe(body.length), ...body]);
}
const text23 = (value: string) => [1, ...utf16(value)];
const text24 = (value: string) => [3, ...enc.encode(value)];

const AUDIO = silentMp3(40);

function file(...parts: (Uint8Array | number[])[]): Blob {
  return new Blob(
    parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p))) as BlobPart[],
  );
}

function png(size = 64): Uint8Array {
  const out = new Uint8Array(size);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (let i = 8; i < size; i++) out[i] = (i * 7) & 255;
  return out;
}
function jpeg(size = 64): Uint8Array {
  const out = new Uint8Array(size);
  out.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < size; i++) out[i] = (i * 13) & 255;
  return out;
}

async function bytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

async function message(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    expect(isToolError(error)).toBe(true);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

function tagLength(out: Uint8Array): number {
  expect(String.fromCharCode(out[0]!, out[1]!, out[2]!)).toBe('ID3');
  return (
    10 +
    (((out[6]! & 127) << 21) | ((out[7]! & 127) << 14) | ((out[8]! & 127) << 7) | (out[9]! & 127))
  );
}

const FULL: TagFields = {
  title: 'Ünïcødé ☕ 日本語のタイトル 🎵',
  artist: 'AC/DC',
  album: 'Ελληνικά — العربية',
  albumArtist: 'Various Artists',
  year: '1999',
  track: '3/12',
  disc: '1/2',
  genre: 'Hard Rock',
  composer: 'Zoë 𝄞 Brönte',
  comment: 'Line one\nLine two — with “quotes”',
};

/* -------------------------------------------------------------- tests */

describe('silentMp3', () => {
  it('makes valid MPEG-1 Layer III frames of 417 bytes', () => {
    expect(readFrameHeader(AUDIO, 0)).toEqual({
      version: '1',
      layer: 3,
      bitrate: 128,
      sampleRate: 44_100,
      channelMode: 'mono',
      length: 417,
    });
    expect(AUDIO.length).toBe(40 * 417);
    expect(readFrameHeader(AUDIO, 417 * 39)?.length).toBe(417);
  });

  it('is read as an MPEG Layer 3 stream by an independent parser', async () => {
    const metadata = await parseBuffer(AUDIO, { mimeType: 'audio/mpeg' });
    expect(metadata.format.container).toBe('MPEG');
    expect(metadata.format.codec).toBe('MPEG 1 Layer 3');
    expect(metadata.format.sampleRate).toBe(44_100);
  });
});

describe('openMp3', () => {
  it('opens an MP3 with no tag', async () => {
    const opened = await openMp3(file(AUDIO), 'a.mp3');
    expect(opened.fields).toEqual(EMPTY_FIELDS);
    expect(opened.cover).toBeNull();
    expect(opened.version).toBeNull();
    expect(opened.hasV1).toBe(false);
    expect(opened.audioStart).toBe(0);
    expect(opened.audioEnd).toBe(AUDIO.length);
    expect(opened.stream).toMatchObject({ bitrate: 128, sampleRate: 44_100, channelMode: 'mono' });
  });

  it('reads every form field of an ID3v2.3 tag, in UTF-16 and Latin-1', async () => {
    const t = tag(3, [
      frame23('TIT2', text23('Título 日本')),
      frame23('TPE1', [0, ...latin1('AC/DC')]),
      frame23('TALB', text23('Album')),
      frame23('TPE2', text23('Band')),
      frame23('TYER', [0, ...latin1('1987')]),
      frame23('TRCK', [0, ...latin1('7/10')]),
      frame23('TPOS', [0, ...latin1('2')]),
      frame23('TCON', text23('Jazz')),
      frame23('TCOM', text23('Composer')),
      frame23('COMM', [1, ...latin1('eng'), ...utf16(''), 0, 0, ...utf16('A comment')]),
      frame23('APIC', [0, ...latin1('image/png'), 0, 3, 0, ...png()]),
    ]);
    const opened = await openMp3(file(t, AUDIO), 'a.mp3');
    expect(opened.version).toBe(3);
    expect(opened.fields).toEqual({
      title: 'Título 日本',
      artist: 'AC/DC',
      album: 'Album',
      albumArtist: 'Band',
      year: '1987',
      track: '7/10',
      disc: '2',
      genre: 'Jazz',
      composer: 'Composer',
      comment: 'A comment',
    });
    expect(opened.cover?.mime).toBe('image/png');
    expect(Array.from(opened.cover!.data)).toEqual(Array.from(png()));
    expect(opened.kept).toEqual([]);
    expect(opened.lost).toEqual([]);
    expect(opened.audioStart).toBe(t.length);
  });

  it('reads an ID3v2.4 tag in UTF-8 and UTF-16BE, and notes a full date it cannot keep', async () => {
    const t = tag(4, [
      frame24('TIT2', text24('Ünïcødé 🎵')),
      frame24('TPE1', [2, ...utf16be('Пётр'), 0, 0, ...utf16be('Ilyich')]),
      frame24('TDRC', text24('2004-05-12')),
    ]);
    const opened = await openMp3(file(t, AUDIO), 'a.mp3');
    expect(opened.fields.title).toBe('Ünïcødé 🎵');
    expect(opened.fields.artist).toBe('Пётр/Ilyich');
    expect(opened.fields.year).toBe('2004');
    expect(opened.lost).toEqual([
      { id: 'TDRC', reason: { kind: 'full-date', date: '2004-05-12' } },
    ]);
  });

  it('reads an ID3v2.2 tag and its picture, and lists its other frames as lost', async () => {
    const t = tag(2, [
      frame22('TT2', [0, ...latin1('Old Title')]),
      frame22('TP1', [0, ...latin1('Old Artist')]),
      frame22('PIC', [0, ...latin1('JPG'), 3, 0, ...jpeg()]),
      frame22('TEN', [0, ...latin1('iTunes')]),
    ]);
    const opened = await openMp3(file(t, AUDIO), 'a.mp3');
    expect(opened.version).toBe(2);
    expect(opened.fields.title).toBe('Old Title');
    expect(opened.fields.artist).toBe('Old Artist');
    expect(opened.cover?.mime).toBe('image/jpeg');
    expect(opened.lost).toEqual([{ id: 'TEN', reason: { kind: 'old-version' } }]);
  });

  it('undoes tag-wide unsynchronisation in ID3v2.3', async () => {
    // The title holds 0xFF 0xFE (a byte-order mark), so it is stored as FF 00 FE.
    const t = tag(3, [frame23('TIT2', text23('ÿ Sync'))], 0x80);
    const raw = Array.from(t.subarray(10));
    const out: number[] = [];
    for (let i = 0; i < raw.length; i++) {
      out.push(raw[i]!);
      if (raw[i] === 0xff) out.push(0);
    }
    const unsynced = Uint8Array.from([...t.subarray(0, 6), ...safe(out.length), ...out]);
    const opened = await openMp3(file(unsynced, AUDIO), 'a.mp3');
    expect(opened.fields.title).toBe('ÿ Sync');
  });

  it('undoes unsynchronisation that an ID3v2.4 tag declares for all its frames', async () => {
    // The tag-wide flag alone says every frame is unsynchronised, even with no frame flag.
    const title = [1, ...utf16('ÿ 2.4')]; // FF FE byte-order mark, then FF for ÿ
    const priv = [...latin1('owner'), 0, 0xff, 0xe0, 0xff, 0x00, 7];
    const unsync = (raw: number[]) =>
      raw.flatMap((b, i) =>
        (b === 0xff && (raw[i + 1] ?? 0) >= 0xe0) || (b === 0xff && raw[i + 1] === 0)
          ? [b, 0]
          : [b],
      );
    const t = tag(4, [frame24('TIT2', unsync(title)), frame24('PRIV', unsync(priv))], 0x80);
    const opened = await openMp3(file(t, AUDIO), 'a.mp3');
    expect(opened.fields.title).toBe('ÿ 2.4');
    expect(Array.from(opened.carried[0]!.subarray(10))).toEqual(priv);
  });

  it('skips an extended header', async () => {
    const frames = frame23('TIT2', text23('After extended'));
    const ext = [0, 0, 0, 6, 0, 0, 0, 0, 0, 0];
    const body = [...ext, ...frames, 0, 0, 0, 0];
    const t = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0x40, ...safe(body.length), ...body]);
    expect((await openMp3(file(t, AUDIO), 'a.mp3')).fields.title).toBe('After extended');
  });

  it('fills the form from an ID3v1 tag, naming its genre number', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    v1.set(latin1('Old song'), 3);
    v1.set(latin1('Old band'), 33);
    v1.set(latin1('Old album'), 63);
    v1.set(latin1('1975'), 93);
    v1.set(latin1('v1 comment'), 97);
    v1[126] = 5;
    v1[127] = 17;
    const opened = await openMp3(file(AUDIO, v1), 'a.mp3');
    expect(opened.hasV1).toBe(true);
    expect(opened.audioEnd).toBe(AUDIO.length);
    expect(opened.fields).toEqual({
      ...EMPTY_FIELDS,
      title: 'Old song',
      artist: 'Old band',
      album: 'Old album',
      year: '1975',
      comment: 'v1 comment',
      track: '5',
      genre: 'Rock',
    });
  });

  it('names a numbered ID3v2 genre', async () => {
    const t = tag(3, [frame23('TCON', [0, ...latin1('(17)')])]);
    expect((await openMp3(file(t, AUDIO), 'a.mp3')).fields.genre).toBe('Rock');
  });

  it('prefers the ID3v2 value over the ID3v1 one', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    v1.set(latin1('Truncated title of thirty char'), 3);
    v1[127] = 255;
    const t = tag(3, [frame23('TIT2', text23('Truncated title of thirty characters and more'))]);
    const opened = await openMp3(file(t, AUDIO, v1), 'a.mp3');
    expect(opened.fields.title).toBe('Truncated title of thirty characters and more');
    expect(opened.audioEnd).toBe(t.length + AUDIO.length);
  });

  it('keeps an APE tag or Lyrics3 block at the end and says so', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    v1.set(latin1('Old'), 3);
    // APEv2 footer: preamble, version 2000, size, item count, flags, reserved.
    const ape = [...latin1('APETAGEX'), 0xd0, 0x07, 0, 0, 32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const apeFooter = [...ape, ...new Array<number>(8).fill(0)];
    const withApe = file(AUDIO, apeFooter, v1);
    const opened = await openMp3(withApe, 'a.mp3');
    expect(opened.endTag).toBe('ape');
    const out = await bytes(await saveMp3(withApe, opened, opened.fields, null));
    expect(
      Buffer.from(out.subarray(tagLength(out))).equals(Buffer.from([...AUDIO, ...apeFooter])),
    ).toBe(true);
    expect((await openMp3(file(AUDIO, apeFooter), 'a.mp3')).endTag).toBe('ape');

    const lyrics = latin1('LYRICSBEGININD00002110000011LYRICS200');
    expect((await openMp3(file(AUDIO, lyrics, v1), 'a.mp3')).endTag).toBe('lyrics3');
    expect((await openMp3(file(AUDIO, v1), 'a.mp3')).endTag).toBeNull();
  });

  it('says a Lyrics3 block may go unread once the ID3v1 tag after it is removed', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    const lyrics = latin1('LYRICSBEGININD00002110000011LYRICS200');
    const ape = [...latin1('APETAGEX'), 0xd0, 0x07, ...new Array<number>(22).fill(0)];
    const notice = async (...parts: (Uint8Array | number[])[]) =>
      endTagNotice(await openMp3(file(AUDIO, ...parts), 'a.mp3'));
    // Readers look for Lyrics3 just before an ID3v1 tag, which saving removes.
    expect(await notice(lyrics, v1)).toBe(
      'The file also has a Lyrics3 block near its end. It stays in the file, but programs find it just before the old ID3v1 tag, which is removed, so they may no longer read it.',
    );
    expect(await notice(lyrics)).toBe(
      'The file also has a Lyrics3 block near its end. It is kept as it is and not edited here.',
    );
    // An APE tag is found at the very end of the file as well, so removing ID3v1 does not hide it.
    expect(await notice(ape, v1)).toBe(await notice(ape));
    expect(await notice(ape)).toContain('APE tag');
    expect(await notice(v1)).toBeNull();
  });

  it('opens a file with a second ID3v2 tag after the first, keeping it and saying so', async () => {
    const first = tag(3, [frame23('TIT2', text23('First'))]);
    // Larger than the part of the file searched for audio: it must be stepped over, not searched.
    const second = tag(3, [
      frame23('TIT2', text23('Second')),
      frame23('APIC', [0, ...latin1('image/png'), 0, 4, 0, ...png(100_000)]),
    ]);
    const input = file(first, second, AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.fields.title).toBe('First');
    expect(opened.extraTags).toBe(1);
    expect(opened.audioStart).toBe(first.length);
    const out = await bytes(await saveMp3(input, opened, opened.fields, null));
    expect(
      Buffer.from(out.subarray(tagLength(out))).equals(Buffer.from([...second, ...AUDIO])),
    ).toBe(true);
    expect((await openMp3(file(first, AUDIO), 'a.mp3')).extraTags).toBe(0);
  });

  it('takes the comment without a description, leaving player data to be carried', async () => {
    const t = tag(3, [
      frame23('COMM', [0, ...latin1('eng'), ...latin1('iTunNORM'), 0, ...latin1(' 0000 0000')]),
      frame23('COMM', [0, ...latin1('fra'), 0, ...latin1('Bonjour')]),
    ]);
    const opened = await openMp3(file(t, AUDIO), 'a.mp3');
    expect(opened.fields.comment).toBe('Bonjour');
    expect(opened.commentLanguage).toBe('fra');
    expect(opened.kept).toEqual([{ id: 'COMM' }]);
  });
});

describe('refusing what is not an MP3', () => {
  const cases: [string, number[], string][] = [
    ['FLAC', [...latin1('fLaC'), 0, 0, 0, 34], 'This is a FLAC file, not an MP3.'],
    [
      'WAV',
      [...latin1('RIFF'), 0, 0, 0, 0, ...latin1('WAVEfmt ')],
      'This is a WAV file, not an MP3.',
    ],
    ['Ogg', [...latin1('OggS'), 0, 2], 'This is an Ogg file (Vorbis, Opus or FLAC), not an MP3.'],
    [
      'M4A',
      [0, 0, 0, 32, ...latin1('ftypM4A '), 0, 0, 0, 0],
      'This is an MPEG-4 file (M4A, AAC or MP4), not an MP3.',
    ],
    [
      'AIFF',
      [...latin1('FORM'), 0, 0, 0, 0, ...latin1('AIFF')],
      'This is an AIFF file, not an MP3.',
    ],
    ['WebM', [0x1a, 0x45, 0xdf, 0xa3, 0, 0], 'This is a WebM or Matroska file, not an MP3.'],
    ['WMA', [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66], 'This is a WMA or ASF file, not an MP3.'],
    ['AAC', [0xff, 0xf1, 0x50, 0x80, 0, 0x1f, 0xfc], 'This is raw AAC audio, not an MP3.'],
  ];
  it.each(cases)('refuses %s, naming it and saying what the tool edits', async (_, head, text) => {
    const result = await message(openMp3(file(head, new Uint8Array(2000)), 'x'));
    expect(result).toBe(`${text} This tool edits the tags of MP3 files only.`);
  });

  it('sees through an ID3 tag in front of a FLAC stream', async () => {
    const t = tag(3, [frame23('TIT2', text23('x'))]);
    expect(await message(openMp3(file(t, latin1('fLaC'), new Uint8Array(100)), 'x'))).toContain(
      'a FLAC file',
    );
  });

  it('refuses MPEG Layer II audio', async () => {
    // MPEG-1 Layer II, 128 kbps, 44.1 kHz: 417 bytes a frame.
    const mp2 = new Uint8Array(417 * 4);
    for (let i = 0; i < 4; i++) mp2.set([0xff, 0xfd, 0x80, 0xc4], i * 417);
    expect(await message(openMp3(file(mp2), 'x'))).toBe(
      'This is MPEG audio Layer I or II (MP1 or MP2), not an MP3. This tool edits the tags of MP3 files only.',
    );
  });

  it('refuses text, random bytes and an empty file', async () => {
    const notMp3 =
      'This file does not look like an MP3. This tool edits the tags of MP3 files only.';
    expect(await message(openMp3(file(enc.encode('hello world')), 'x'))).toBe(notMp3);
    const noise = new Uint8Array(5000);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 37 + 11) & 0x7f;
    expect(await message(openMp3(file(noise), 'x'))).toBe(notMp3);
    expect(await message(openMp3(file(new Uint8Array(0)), 'x'))).toBe('This file is empty.');
  });
});

describe('hostile and damaged files', () => {
  it('refuses a tag that claims to be larger than the file', async () => {
    const t = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f]);
    expect(await message(openMp3(file(t, AUDIO), 'x'))).toBe(
      'The tag at the start of this file says it is 256 MB, but the whole file is 16.3 KB. The file is damaged or cut short, so it was not changed.',
    );
  });

  it('refuses a tag size that breaks the ID3 rules', async () => {
    const t = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0x80]);
    expect(await message(openMp3(file(t, AUDIO), 'x'))).toBe(
      'The tag at the start of this file is damaged: its size is not written the way ID3 requires.',
    );
  });

  it('refuses an ID3 version it does not know', async () => {
    const t = Uint8Array.from([0x49, 0x44, 0x33, 5, 0, 0, 0, 0, 0, 0]);
    expect(await message(openMp3(file(t, AUDIO), 'x'))).toContain('ID3v2.5 tag');
  });

  it('reads what it can of a tag whose frame claims more bytes than the tag has', async () => {
    const good = frame23('TIT2', text23('Good'));
    const liar = [...latin1('TALB'), 0x7f, 0xff, 0xff, 0xff, 0, 0, 1, 2, 3];
    const t = tag(3, [good, liar], 0, 0);
    const opened = await openMp3(file(t, AUDIO), 'x');
    expect(opened.fields.title).toBe('Good');
    expect(opened.lost).toEqual([{ id: '', reason: { kind: 'damaged', bytes: liar.length } }]);
  });

  it('stops at the frame cap instead of reading endless tiny frames', async () => {
    const tiny = frame23('PCNT', [0, 0, 0, 1]);
    const frames = new Array<number[]>(MAX_FRAMES + 50).fill(tiny);
    const opened = await openMp3(file(tag(3, frames), AUDIO), 'x');
    expect(opened.kept).toHaveLength(MAX_FRAMES);
    expect(opened.lost).toEqual([{ id: '', reason: { kind: 'too-many' } }]);
  });

  it('keeps a file cut short in the middle of an audio frame as it is', async () => {
    const cut = AUDIO.subarray(0, 417 * 3 + 100);
    const input = file(tag(3, []), cut);
    const opened = await openMp3(input, 'x');
    const out = await bytes(await saveMp3(input, opened, { ...EMPTY_FIELDS, title: 'Cut' }, null));
    expect(Array.from(out.subarray(tagLength(out)))).toEqual(Array.from(cut));
  });

  it('opens a file made of a single frame', async () => {
    const one = AUDIO.subarray(0, 417);
    expect((await openMp3(file(one), 'x')).stream.layer).toBe(3);
  });

  it('does not give the bit rate of a VBR header frame as the bit rate of the file', async () => {
    const line = async (marker: string, at: number) => {
      const audio = silentMp3(40);
      audio.set(latin1(marker), at);
      const t = tag(3, [frame23('TIT2', text23('x'))]);
      const opened = await openMp3(file(t, audio), 'x');
      expect(opened.audioStart).toBe(t.length);
      return streamLine(opened.stream, opened.vbr);
    };
    // Mono MPEG-1: the Xing header follows 17 bytes of side information; VBRI is always at 36.
    expect(await line('Xing', 4 + 17)).toBe(
      'Audio: MPEG-1 Layer III, variable bit rate, 44.1 kHz, mono',
    );
    expect(await line('VBRI', 36)).toBe(
      'Audio: MPEG-1 Layer III, variable bit rate, 44.1 kHz, mono',
    );
    // "Info" is the same header written for a constant bit rate.
    expect(await line('Info', 4 + 17)).toBe('Audio: MPEG-1 Layer III, 128 kbps, 44.1 kHz, mono');
  });
});

describe('saveMp3', () => {
  it('writes every field and the cover, and copies the audio byte for byte', async () => {
    const input = file(AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    const cover = readCover(png(5000));
    const out = await bytes(await saveMp3(input, opened, FULL, cover));
    expect(out[3]).toBe(3);
    expect(Array.from(out.subarray(tagLength(out)))).toEqual(Array.from(AUDIO));

    // Our own reader gets every value back exactly.
    const reopened = await openMp3(file(out), 'a.mp3');
    expect(reopened.fields).toEqual(FULL);
    expect(Array.from(reopened.cover!.data)).toEqual(Array.from(png(5000)));

    // And so does an independent parser.
    const metadata = await parseBuffer(out, { mimeType: 'audio/mpeg' });
    expect(metadata.format.tagTypes).toEqual(['ID3v2.3']);
    expect(metadata.common.title).toBe(FULL.title);
    expect(metadata.common.album).toBe(FULL.album);
    expect(metadata.common.albumArtist).toBe(FULL.albumArtist);
    expect(metadata.common.year).toBe(1999);
    expect([metadata.common.trackNumber, metadata.common.trackTotal]).toEqual([3, 12]);
    expect([metadata.common.discNumber, metadata.common.discTotal]).toEqual([1, 2]);
    expect(metadata.common.genres).toEqual(['Hard Rock']);
    expect(metadata.common.comments?.[0]?.text).toBe(FULL.comment);
    expect(metadata.common.picture?.[0]?.format).toBe('image/png');
    expect(metadata.common.picture?.[0]?.type).toBe('Cover (front)');
  });

  it('round-trips text in many scripts', async () => {
    const samples = [
      'Ελληνικά',
      'Кириллица',
      'עברית',
      'العربية',
      'हिन्दी',
      '中文简体',
      '한국어',
      'ไทย',
      'é combining',
      '👩‍👩‍👧 family',
      '𝔘𝔫𝔦𝔠𝔬𝔡𝔢',
    ];
    const input = file(AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    for (const title of samples) {
      const out = await saveMp3(input, opened, { ...EMPTY_FIELDS, title, artist: title }, null);
      const reopened = await openMp3(out, 'a.mp3');
      expect(reopened.fields.title).toBe(title);
      expect(reopened.fields.artist).toBe(title);
    }
  });

  it('replaces the old tag and removes an ID3v1 tag, keeping the audio identical', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    v1.set(latin1('v1'), 3);
    const old = tag(4, [frame24('TIT2', text24('Old'))], 0, 3000);
    const input = file(old, AUDIO, v1);
    const opened = await openMp3(input, 'a.mp3');
    const out = await bytes(await saveMp3(input, opened, { ...opened.fields, title: 'New' }, null));
    const start = tagLength(out);
    expect(Array.from(out.subarray(start))).toEqual(Array.from(AUDIO));
    expect(out.length).toBe(start + AUDIO.length);
    const reopened = await openMp3(file(out), 'a.mp3');
    expect(reopened.fields.title).toBe('New');
    expect(reopened.hasV1).toBe(false);
  });

  it('removes the cover when asked', async () => {
    const t = tag(3, [frame23('APIC', [0, ...latin1('image/jpeg'), 0, 3, 0, ...jpeg()])]);
    const input = file(t, AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.cover).not.toBeNull();
    const out = await saveMp3(input, opened, opened.fields, null);
    expect((await openMp3(out, 'a.mp3')).cover).toBeNull();
    const metadata = await parseBuffer(await bytes(out), { mimeType: 'audio/mpeg' });
    expect(metadata.common.picture).toBeUndefined();
  });

  it('leaves out emptied fields', async () => {
    const t = tag(3, [frame23('TIT2', text23('Gone')), frame23('TALB', text23('Stays'))]);
    const input = file(t, AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    const out = await saveMp3(input, opened, { ...opened.fields, title: '  ' }, null);
    const metadata = await parseBuffer(await bytes(out), { mimeType: 'audio/mpeg' });
    expect(metadata.common.title).toBeUndefined();
    expect(metadata.common.album).toBe('Stays');
  });

  it('carries over what the form does not show from an ID3v2.3 tag, byte for byte', async () => {
    const lyrics = frame23('USLT', [1, ...latin1('eng'), ...utf16(''), 0, 0, ...utf16('La la 🎶')]);
    const txxx = frame23('TXXX', [0, ...latin1('REPLAYGAIN_TRACK_GAIN'), 0, ...latin1('-6.2 dB')]);
    const popm = frame23('POPM', [...latin1('a@b.c'), 0, 196, 0, 0, 0, 9]);
    const priv = frame23('PRIV', [...latin1('WM/Provider'), 0, 1, 2, 3]);
    const back = frame23('APIC', [0, ...latin1('image/jpeg'), 0, 4, 0, ...jpeg(40)]);
    const front = frame23('APIC', [0, ...latin1('image/png'), 0, 3, 0, ...png()]);
    const input = file(tag(3, [lyrics, txxx, popm, priv, back, front]), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.kept).toEqual([
      { id: 'USLT' },
      { id: 'TXXX', detail: 'REPLAYGAIN_TRACK_GAIN' },
      { id: 'POPM' },
      { id: 'PRIV', detail: 'WM/Provider' },
      { id: 'APIC' },
    ]);
    expect(opened.cover?.type).toBe(3);
    const out = await bytes(
      await saveMp3(input, opened, { ...EMPTY_FIELDS, title: 'T' }, opened.cover),
    );
    const hex = (a: number[] | Uint8Array) => Buffer.from(Uint8Array.from(a)).toString('hex');
    for (const frame of [lyrics, txxx, popm, priv, back]) expect(hex(out)).toContain(hex(frame));

    const metadata = await parseBuffer(out, { mimeType: 'audio/mpeg' });
    expect(metadata.common.lyrics?.[0]?.text).toBe('La la 🎶');
    expect(metadata.common.picture?.map((p) => p.type)).toEqual(['Cover (front)', 'Cover (back)']);
    const native = metadata.native['ID3v2.3'] ?? [];
    expect(native.find((t) => t.id === 'TXXX:REPLAYGAIN_TRACK_GAIN')?.value).toBe('-6.2 dB');
    expect(native.some((t) => t.id === 'POPM')).toBe(true);
    expect(native.some((t) => t.id === 'PRIV')).toBe(true);
  });

  it('converts ID3v2.4 frames to ID3v2.3, re-encoding UTF-8 text', async () => {
    const lyrics = frame24('USLT', [3, ...latin1('eng'), 0, ...enc.encode('Слова песни ♪')]);
    const txxx = frame24('TXXX', [3, ...enc.encode('MOOD'), 0, ...enc.encode('calme')]);
    const sort = frame24('TSOP', text24('Beatles, The'));
    const url = frame24('WOAR', latin1('https://example.org/'));
    const chapter = frame24('CHAP', [
      ...latin1('ch0'),
      0,
      ...be32(0),
      ...be32(5000),
      ...be32(0xffffffff),
      ...be32(0xffffffff),
      ...frame24('TIT2', text24('Intro ✨')),
    ]);
    const toc = frame24('CTOC', [...latin1('toc'), 0, 3, 1, ...latin1('ch0'), 0]);
    const seek = frame24('SEEK', [0, 0, 0, 10]);
    const input = file(tag(4, [lyrics, txxx, sort, url, chapter, toc, seek]), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.kept.map((k) => k.id)).toEqual(['USLT', 'TXXX', 'TSOP', 'WOAR', 'CHAP', 'CTOC']);
    expect(opened.lost).toEqual([{ id: 'SEEK', reason: { kind: 'positional' } }]);

    const out = await bytes(await saveMp3(input, opened, opened.fields, null));
    const metadata = await parseBuffer(out, { mimeType: 'audio/mpeg' }, { includeChapters: true });
    expect(metadata.format.tagTypes).toEqual(['ID3v2.3']);
    expect(metadata.common.lyrics?.[0]?.text).toBe('Слова песни ♪');
    const native = metadata.native['ID3v2.3'] ?? [];
    expect(native.find((t) => t.id === 'TXXX:MOOD')?.value).toBe('calme');
    expect(native.find((t) => t.id === 'TSOP')?.value).toBe('Beatles, The');
    expect(native.find((t) => t.id === 'WOAR')?.value).toBe('https://example.org/');
    const chap = native.find((t) => t.id === 'CHAP')?.value as
      { frames?: Map<string, unknown> } | undefined;
    expect(chap).toBeDefined();

    // The chapter's own title was converted too, from UTF-8 to UTF-16 with a byte-order mark.
    const chapterTitle = Buffer.from(frame23('TIT2', [1, ...utf16('Intro ✨')]));
    expect(Buffer.from(out).includes(chapterTitle)).toBe(true);
    const reopened = await openMp3(file(out), 'a.mp3');
    expect(reopened.kept.map((k) => k.id)).toEqual([
      'USLT',
      'TXXX',
      'TSOP',
      'WOAR',
      'CHAP',
      'CTOC',
    ]);
    expect(Array.from(out.subarray(tagLength(out)))).toEqual(Array.from(AUDIO));
  });

  it('drops what cannot be carried, and says why', async () => {
    const discard = frame23('TXXX', [0, ...latin1('x'), 0, ...latin1('y')], 0x80);
    const kept = frame23('TXXX', [0, ...latin1('k'), 0, ...latin1('v')]);
    const opened3 = await openMp3(file(tag(3, [discard, kept]), AUDIO), 'a.mp3');
    expect(opened3.lost).toEqual([{ id: 'TXXX', detail: 'x', reason: { kind: 'discard' } }]);
    expect(opened3.kept).toEqual([{ id: 'TXXX', detail: 'k' }]);

    const compressed = frame24('TXXX', [0, 0, 0, 9, 1, 2, 3], 0, 0x09);
    const unknownEncoding = frame24('SYLT', [3, ...latin1('eng'), 2, 1, 0]);
    const opened4 = await openMp3(file(tag(4, [compressed, unknownEncoding]), AUDIO), 'a.mp3');
    expect(opened4.lost.map((l) => l.reason)).toEqual([
      { kind: 'compressed' },
      { kind: 'encoding' },
    ]);
  });

  it('names what inside a chapter cannot be carried, keeping the rest of the chapter', async () => {
    const title = frame24('TIT2', text24('Part one'));
    const subtitle = frame24('TIT3', [0, 0, 0, 9, 1, 2, 3], 0, 0x09); // compressed
    const chapter = frame24('CHAP', [
      ...latin1('ch1'),
      0,
      ...be32(0),
      ...be32(1000),
      ...be32(0xffffffff),
      ...be32(0xffffffff),
      ...title,
      ...subtitle,
    ]);
    const toc = frame24('CTOC', [
      ...latin1('toc'),
      0,
      3,
      1,
      ...latin1('ch1'),
      0,
      ...frame24('TIT2', [3, 1], 0, 0x04), // encrypted
    ]);
    const opened = await openMp3(file(tag(4, [chapter, toc]), AUDIO), 'a.mp3');
    expect(opened.kept).toEqual([{ id: 'CHAP' }, { id: 'CTOC' }]);
    expect(opened.lost.map(lostLine)).toEqual([
      'Subtitle (TIT3, in chapter “ch1”): stored compressed or encrypted, which this tool cannot convert',
      'Title (TIT2, in table of contents “toc”): stored compressed or encrypted, which this tool cannot convert',
    ]);
    const kept = Buffer.from(opened.carried[0]!);
    expect(kept.includes(Buffer.from(frame23('TIT2', [1, ...utf16('Part one')])))).toBe(true);
  });

  it('names a form field it cannot read because it is compressed or encrypted', async () => {
    // ID3v2.3: zlib-compressed title (flag 0x80, 4-byte size first); ID3v2.4: encrypted album.
    const title = frame23('TIT2', [0, 0, 0, 12, 0x78, 0x9c, 1, 2, 3], 0, 0x80);
    const opened3 = await openMp3(file(tag(3, [title]), AUDIO), 'a.mp3');
    expect(opened3.fields.title).toBe('');
    expect(opened3.lost).toEqual([{ id: 'TIT2', reason: { kind: 'compressed' } }]);
    expect(lostLine(opened3.lost[0]!)).toBe(
      'Title (TIT2): stored compressed or encrypted, which this tool cannot convert',
    );
    const album = frame24('TALB', [1, 9, 9, 9], 0, 0x04);
    const opened4 = await openMp3(file(tag(4, [album]), AUDIO), 'a.mp3');
    expect(opened4.lost).toEqual([{ id: 'TALB', reason: { kind: 'compressed' } }]);
  });

  it('gives the same tag when an edited file is saved again', async () => {
    const input = file(
      tag(4, [frame24('USLT', [3, ...latin1('eng'), 0, ...enc.encode('words')])]),
      AUDIO,
    );
    const first = await openMp3(input, 'a.mp3');
    const once = await saveMp3(input, first, FULL, readCover(jpeg(300)));
    const second = await openMp3(once, 'a.mp3');
    expect(second.fields).toEqual(FULL);
    expect(second.kept).toEqual([{ id: 'USLT' }]);
    const twice = await saveMp3(once, second, second.fields, second.cover);
    expect(Array.from(await bytes(twice))).toEqual(Array.from(await bytes(once)));
  });

  it('handles very long values', async () => {
    const comment = 'Ω'.repeat(200_000);
    const input = file(AUDIO);
    const out = await saveMp3(
      input,
      await openMp3(input, 'a.mp3'),
      { ...EMPTY_FIELDS, comment },
      null,
    );
    expect((await openMp3(out, 'a.mp3')).fields.comment).toBe(comment);
  });

  it('keeps a large audio stream identical without reading it into the tag', async () => {
    const big = silentMp3(12_000); // about 5 MB
    const input = file(tag(3, [frame23('TIT2', text23('x'))]), big);
    const opened = await openMp3(input, 'a.mp3');
    const out = await bytes(await saveMp3(input, opened, FULL, null));
    const start = tagLength(out);
    expect(out.length - start).toBe(big.length);
    expect(Buffer.from(out.subarray(start)).equals(Buffer.from(big))).toBe(true);
  });
});

describe('chapter byte offsets', () => {
  const NONE = 0xffffffff;
  const chapterBody = (element: string, start: number, end: number) => [
    ...latin1(element),
    0,
    ...be32(0),
    ...be32(1000),
    ...be32(start),
    ...be32(end),
  ];
  /** The start and end byte offsets of the chapter `element` in a saved file. */
  function offsetsOf(out: Uint8Array, element: string): [number, number] {
    const head = Buffer.from([...latin1(element), 0, ...be32(0), ...be32(1000)]);
    const at = Buffer.from(out).indexOf(head) + head.length;
    expect(at).toBeGreaterThan(head.length);
    const view = new DataView(out.buffer, out.byteOffset);
    return [view.getUint32(at), view.getUint32(at + 4)];
  }

  it.each([
    ['larger', 16],
    ['smaller', 20_000],
  ])('moves real offsets with the audio when the new tag is %s', async (_, padding) => {
    const frames = (start: number) => [
      frame23('TIT2', text23('Old')),
      frame23('CHAP', chapterBody('ch1', start + 417 * 2, start + 417 * 5)),
      frame23('CHAP', chapterBody('ch2', NONE, NONE)),
    ];
    // The offsets depend on where the audio starts, which depends on the tag's size.
    const oldStart = tag(3, frames(0), 0, padding).length;
    const t = tag(3, frames(oldStart), 0, padding);
    expect(t.length).toBe(oldStart);
    const input = file(t, AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.lost).toEqual([]);
    const out = await bytes(await saveMp3(input, opened, { ...EMPTY_FIELDS, title: 'New' }, null));
    const newStart = tagLength(out);
    if (padding > 1000) expect(newStart).toBeLessThan(oldStart);
    else expect(newStart).toBeGreaterThan(oldStart);
    const [start, end] = offsetsOf(out, 'ch1');
    expect([start, end]).toEqual([newStart + 417 * 2, newStart + 417 * 5]);
    // Each still points at the first byte of an audio frame.
    expect([out[start], out[start + 1], out[end], out[end + 1]]).toEqual([0xff, 0xfb, 0xff, 0xfb]);
    expect(offsetsOf(out, 'ch2')).toEqual([NONE, NONE]);
    expect(Array.from(out.subarray(newStart))).toEqual(Array.from(AUDIO));
  });

  it('moves the offsets of an ID3v2.4 chapter too', async () => {
    const frames = (start: number) => [frame24('CHAP', chapterBody('v4', start + 417, NONE))];
    const oldStart = tag(4, frames(0)).length;
    const input = file(tag(4, frames(oldStart)), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    const out = await bytes(await saveMp3(input, opened, opened.fields, null));
    expect(offsetsOf(out, 'v4')).toEqual([tagLength(out) + 417, NONE]);
  });

  it('clears an offset that points inside the old tag, and says so', async () => {
    const input = file(tag(3, [frame23('CHAP', chapterBody('bad', 4, NONE))]), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    // The chapter is kept, so it is not listed as lost: it is listed as changed.
    expect(opened.kept).toEqual([{ id: 'CHAP' }]);
    expect(opened.lost).toEqual([]);
    expect(opened.changed.map(lostLine)).toEqual([
      'Chapter (CHAP, bad): its byte position pointed inside the old tag, so only its start and end times are kept',
    ]);
    const out = await bytes(await saveMp3(input, opened, opened.fields, null));
    expect(offsetsOf(out, 'bad')).toEqual([NONE, NONE]);
  });

  it('names a compressed chapter, whose offsets it cannot reach', async () => {
    const packed = frame23('CHAP', [0, 0, 0, 40, 0x78, 0x9c, 1, 2, 3], 0, 0x80);
    const opened = await openMp3(file(tag(3, [packed]), AUDIO), 'a.mp3');
    expect(opened.kept).toEqual([{ id: 'CHAP' }]);
    expect(opened.lost).toEqual([]);
    expect(opened.changed.map(lostLine)).toEqual([
      'Chapter (CHAP): it is stored compressed or encrypted, so its byte positions cannot be moved with the audio and may point to the wrong place',
    ]);
  });

  it('moves offsets past a second ID3v2 tag, which stays between the new tag and the audio', async () => {
    const second = tag(3, [frame23('TIT2', text23('Older'))], 0, 300);
    const frames = (start: number) => [
      frame23(
        'CHAP',
        chapterBody('ch', start + second.length + 417, start + second.length + 417 * 4),
      ),
    ];
    const oldStart = tag(3, frames(0)).length;
    const input = file(tag(3, frames(oldStart)), second, AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.extraTags).toBe(1);
    expect(opened.changed).toEqual([]);
    const out = await bytes(await saveMp3(input, opened, { ...EMPTY_FIELDS, title: 'New' }, null));
    const audioAt = tagLength(out) + second.length;
    const [start, end] = offsetsOf(out, 'ch');
    expect([start, end]).toEqual([audioAt + 417, audioAt + 417 * 4]);
    expect([out[start], out[start + 1], out[end], out[end + 1]]).toEqual([0xff, 0xfb, 0xff, 0xfb]);
  });

  it('counts offsets from 0 in a file that had no ID3v2 tag', async () => {
    // Chapters live in an ID3v2 tag, so a file without one has none to move; the shift
    // itself, from an audio start of 0, is checked by giving such a file a chapter to carry.
    const input = file(AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect([opened.audioStart, opened.chapterOffsets]).toEqual([0, []]);
    const chapter = Uint8Array.from(frame23('CHAP', chapterBody('c0', 417, NONE)));
    const at = 10 + 'c0'.length + 1 + 8; // header, element id and its terminator, two times
    const tagBytes = await buildTag(
      { ...opened, carried: [chapter], chapterOffsets: [{ part: 0, at }] },
      EMPTY_FIELDS,
      null,
    );
    const out = new Uint8Array([...tagBytes, ...AUDIO]);
    expect(offsetsOf(out, 'c0')).toEqual([tagBytes.length + 417, NONE]);
    expect([out[tagBytes.length + 417], out[tagBytes.length + 418]]).toEqual([0xff, 0xfb]);
  });

  it('keeps an end offset at or past the end of the audio at the new end of the audio', async () => {
    const v1 = new Uint8Array(128);
    v1.set(latin1('TAG'));
    const frames = (start: number) => [
      // Ends exactly where the audio ends: "to the end".
      frame23('CHAP', chapterBody('last', start + 417, start + AUDIO.length)),
      // Ends inside the ID3v1 tag, which saving removes.
      frame23('CHAP', chapterBody('over', start + 417 * 2, start + AUDIO.length + 50)),
    ];
    const oldStart = tag(3, frames(0)).length;
    const input = file(tag(3, frames(oldStart)), AUDIO, v1);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.changed.map(lostLine)).toEqual([
      'Chapter (CHAP, over): its byte position pointed past the end of the audio, so it now points to the end of the audio',
    ]);
    const out = await bytes(await saveMp3(input, opened, opened.fields, null));
    const newStart = tagLength(out);
    expect(out.length).toBe(newStart + AUDIO.length);
    expect(offsetsOf(out, 'last')).toEqual([newStart + 417, out.length]);
    expect(offsetsOf(out, 'over')).toEqual([newStart + 417 * 2, out.length]);
  });

  it('keeps a chapter too short to hold byte positions as it is, with nothing to say', async () => {
    // It has no offsets to move, so it is carried byte for byte and nothing about it changes.
    const short = frame23('CHAP', [...latin1('cut'), 0, ...be32(0), ...be32(1000), 0xff]);
    const opened = await openMp3(file(tag(3, [short]), AUDIO), 'a.mp3');
    expect(opened.kept).toEqual([{ id: 'CHAP' }]);
    expect(opened.lost).toEqual([]);
    expect(opened.changed).toEqual([]);
    expect(Buffer.from(opened.carried[0]!)).toEqual(Buffer.from(short));
  });
});

describe('frames that exist only in ID3v2.4', () => {
  const people = (...values: string[]) => [
    1,
    ...values.flatMap((value, i) => [...(i > 0 ? [0, 0] : []), ...utf16(value)]),
  ];

  it('converts TIPL and TMCL into one IPLS, the TIPL pairs first', async () => {
    const tipl = frame24('TIPL', [3, ...enc.encode('producer'), 0, ...enc.encode('Zoë')]);
    const tmcl = frame24('TMCL', [
      3,
      ...enc.encode('guitar'),
      0,
      ...enc.encode('Ann'),
      0,
      ...enc.encode('drums'),
      0,
      ...enc.encode('Bo'),
    ]);
    const input = file(tag(4, [tmcl, frame24('TIT2', text24('x')), tipl]), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.kept).toEqual([{ id: 'IPLS', detail: 'from TIPL and TMCL' }]);
    expect(opened.renamed).toEqual([]);
    expect(opened.lost).toEqual([]);
    const out = Buffer.from(await bytes(await saveMp3(input, opened, opened.fields, null)));
    const ipls = frame23('IPLS', people('producer', 'Zoë', 'guitar', 'Ann', 'drums', 'Bo'));
    expect(out.includes(Buffer.from(ipls))).toBe(true);
    expect(out.indexOf('IPLS')).toBe(out.lastIndexOf('IPLS'));
    expect(out.includes('TIPL')).toBe(false);
    expect(out.includes('TMCL')).toBe(false);

    const onlyMusicians = await openMp3(file(tag(4, [tmcl]), AUDIO), 'a.mp3');
    expect(onlyMusicians.kept).toEqual([{ id: 'IPLS', detail: 'from TMCL' }]);
    expect(Buffer.from(onlyMusicians.carried[0]!)).toEqual(
      Buffer.from(frame23('IPLS', people('guitar', 'Ann', 'drums', 'Bo'))),
    );
  });

  it('merges an IPLS already in the tag after TIPL and TMCL, losing nothing', async () => {
    const ipls = frame24('IPLS', [0, ...latin1('engineer'), 0, ...latin1('Cy')]);
    const tmcl = frame24('TMCL', [3, ...enc.encode('bass'), 0, ...enc.encode('Di')]);
    const tipl = frame24('TIPL', [3, ...enc.encode('producer'), 0, ...enc.encode('Zoë')]);
    const opened = await openMp3(file(tag(4, [ipls, tmcl, tipl]), AUDIO), 'a.mp3');
    expect(opened.kept).toEqual([{ id: 'IPLS', detail: 'from TIPL and TMCL' }]);
    expect(opened.carried).toHaveLength(1);
    expect(Buffer.from(opened.carried[0]!)).toEqual(
      Buffer.from(frame23('IPLS', people('producer', 'Zoë', 'bass', 'Di', 'engineer', 'Cy'))),
    );
  });

  it('keeps pairs aligned when a TIPL or TMCL holds an odd number of strings', async () => {
    // A role without a name (with a trailing terminator), then a full pair.
    const tipl = frame24('TIPL', [
      3,
      ...enc.encode('producer'),
      0,
      ...enc.encode('Zoë'),
      0,
      ...enc.encode('mixer'),
      0,
    ]);
    const tmcl = frame24('TMCL', [3, ...enc.encode('guitar'), 0, ...enc.encode('Ann')]);
    const opened = await openMp3(file(tag(4, [tipl, tmcl]), AUDIO), 'a.mp3');
    expect(Buffer.from(opened.carried[0]!)).toEqual(
      Buffer.from(frame23('IPLS', people('producer', 'Zoë', 'mixer', '', 'guitar', 'Ann'))),
    );
  });

  it('converts TDOR to TORY, naming a full date of which only the year is kept', async () => {
    const year = await openMp3(file(tag(4, [frame24('TDOR', text24('1971'))]), AUDIO), 'a.mp3');
    expect(year.kept).toEqual([{ id: 'TORY', detail: 'from TDOR' }]);
    expect(year.lost).toEqual([]);
    expect(Buffer.from(year.carried[0]!)).toEqual(
      Buffer.from(frame23('TORY', [0, ...latin1('1971')])),
    );

    const date = await openMp3(
      file(tag(4, [frame24('TDOR', text24('1969-09-26'))]), AUDIO),
      'a.mp3',
    );
    expect(date.kept).toEqual([{ id: 'TORY', detail: 'from TDOR' }]);
    expect(date.lost.map(lostLine)).toEqual([
      'Original year (TDOR): the full date was 1969-09-26; only the year is kept',
    ]);

    // With no year to take, or a TORY already there, TDOR is kept as it is and named.
    const odd = await openMp3(file(tag(4, [frame24('TDOR', text24('spring'))]), AUDIO), 'a.mp3');
    expect(odd.renamed).toEqual([{ id: 'TDOR' }]);
    const both = await openMp3(
      file(tag(4, [frame24('TORY', text24('1970')), frame24('TDOR', text24('1971'))]), AUDIO),
      'a.mp3',
    );
    expect(both.kept.map((k) => k.id)).toEqual(['TORY', 'TDOR']);
    expect(both.renamed).toEqual([{ id: 'TDOR' }]);
  });

  it.each([
    ['TDEN', text24('2020-01-01')],
    ['TDRL', text24('2020-02-02')],
    ['TDTG', text24('2020-03-03')],
    ['TMOO', text24('calm')],
    ['TPRO', text24('2020 Label')],
    ['TSOA', text24('Album, The')],
    ['TSOP', text24('Band, The')],
    ['TSOT', text24('Song, The')],
    ['TSST', text24('Side A')],
    ['RVA2', [...latin1('track'), 0, 1, 0xfe, 0x00, 0]],
    ['EQU2', [0, ...latin1('eq'), 0, 0x01, 0x00, 0xff, 0x00]],
  ])('keeps %s under its ID3v2.4 name and says so', async (id, body) => {
    const input = file(tag(4, [frame24(id, body)]), AUDIO);
    const opened = await openMp3(input, 'a.mp3');
    expect(opened.kept.map((k) => k.id)).toEqual([id]);
    expect(opened.renamed).toEqual([{ id }]);
    const out = Buffer.from(await bytes(await saveMp3(input, opened, opened.fields, null)));
    expect(out.includes(id)).toBe(true);
  });

  it('names an ID3v2.4 frame found in an ID3v2.3 tag too', async () => {
    const opened = await openMp3(file(tag(3, [frame23('TSOP', text23('Band, The'))]), AUDIO), 'a');
    expect(opened.renamed).toEqual([{ id: 'TSOP' }]);
    expect(frameLabel(opened.renamed[0]!)).toBe('Artist sort order (TSOP)');
  });
});

describe('readCover', () => {
  it('takes JPEG and PNG', () => {
    expect(readCover(jpeg()).mime).toBe('image/jpeg');
    expect(readCover(png()).mime).toBe('image/png');
    expect(readCover(png()).type).toBe(3);
  });

  it('refuses what is not a JPEG or PNG, empty files and huge images', () => {
    const fail = (data: Uint8Array) => {
      try {
        readCover(data);
      } catch (error) {
        expect(isToolError(error)).toBe(true);
        return (error as Error).message;
      }
      throw new Error('expected a ToolError');
    };
    expect(fail(enc.encode('GIF89a not allowed'))).toBe(
      'That file is not a JPEG or PNG image. Choose a JPEG or PNG for the cover.',
    );
    expect(fail(enc.encode('<svg></svg>'))).toContain('not a JPEG or PNG');
    expect(fail(new Uint8Array(0))).toBe('That image file is empty.');
    const huge = new Uint8Array(MAX_COVER_BYTES + 1);
    huge.set([0xff, 0xd8, 0xff]);
    expect(fail(huge)).toBe(
      'That image is 10 MB. Covers can be up to 10 MB; a smaller image is kinder to players and phones too.',
    );
    huge.fill(0);
    expect(() =>
      readCover(huge.subarray(0, MAX_COVER_BYTES).fill(0xff, 0, 3).fill(0xd8, 1, 2)),
    ).not.toThrow();
  });
});

describe('checkFields', () => {
  it('accepts good values and trims them', () => {
    expect(checkFields({ ...EMPTY_FIELDS, year: ' 2001 ', track: '1', disc: '10/12' })).toEqual({
      ...EMPTY_FIELDS,
      year: '2001',
      track: '1',
      disc: '10/12',
    });
  });

  it('strips NUL characters, which would end a value early', () => {
    expect(checkFields({ ...EMPTY_FIELDS, title: 'a\u0000b' }).title).toBe('ab');
  });

  it.each([
    ['year', '99', '“99” is not a year. Use four digits, such as 1999, or leave it empty.'],
    [
      'year',
      '2004-05-12',
      '“2004-05-12” is not a year. Use four digits, such as 1999, or leave it empty.',
    ],
    [
      'track',
      'three',
      '“three” is not a track number. Use a number such as 3, or 3/12, or leave it empty.',
    ],
    [
      'track',
      '3/',
      '“3/” is not a track number. Use a number such as 3, or 3/12, or leave it empty.',
    ],
    ['disc', '-1', '“-1” is not a disc number. Use a number such as 1, or 1/2, or leave it empty.'],
  ] as const)('refuses %s “%s”', async (key, value, text) => {
    expect(
      await message(
        buildTag(
          { carried: [], commentLanguage: 'eng', commentDescription: '' },
          { ...EMPTY_FIELDS, [key]: value },
          null,
        ),
      ),
    ).toBe(text);
  });
});

describe('id3 internals', () => {
  it('reads plain sizes that some writers put in ID3v2.4', () => {
    const body = latin1('Hello'.padEnd(200, '.'));
    const frame = [...latin1('TXXX'), ...be32(body.length + 1), 0, 0, 0, ...body];
    const next = frame24('TIT2', text24('next'));
    const { frames } = readFrames(Uint8Array.from([...frame, ...next]), 4);
    expect(frames.map((f) => f.id)).toEqual(['TXXX', 'TIT2']);
  });

  it('keeps a group byte when converting from ID3v2.4', () => {
    const converted = convertFrame(
      { id: 'PCNT', status: 0, format: 0x40, data: Uint8Array.from([7, 0, 0, 0, 5]) },
      4,
    );
    expect('bytes' in converted && Array.from(converted.bytes)).toEqual([
      ...latin1('PCNT'),
      0,
      0,
      0,
      5,
      0,
      0x20,
      7,
      0,
      0,
      0,
      5,
    ]);
  });
});
