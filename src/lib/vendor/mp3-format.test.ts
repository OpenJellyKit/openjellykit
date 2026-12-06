import { describe, expect, it } from 'vitest';
import {
  crc16,
  listFrames,
  makeStreamTag,
  mp3Bitrate,
  mp3Bitrates,
  mp3SampleRate,
  readFrameHeader,
  readMp3Stream,
} from './mp3-format';

/** A layer III frame of `size` bytes with this header and silent content. */
function frame(header: number, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, header);
  return bytes;
}

// MPEG-1 layer III, no CRC, 128 kbps, 44.1 kHz, joint stereo: 417 bytes, 418 padded.
const MPEG1_128 = 0xfffb9064;
// MPEG-2 layer III, no CRC, 64 kbps, 22.05 kHz, mono.
const MPEG2_64_MONO = 0xfff380c4;

describe('the sample rates and bitrates an MP3 can hold', () => {
  it('keeps a rate MP3 has and moves any other to the nearest it has', () => {
    for (const rate of [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000]) {
      expect(mp3SampleRate(rate)).toBe(rate);
    }
    expect(mp3SampleRate(88200)).toBe(44100);
    expect(mp3SampleRate(176400)).toBe(44100);
    expect(mp3SampleRate(96000)).toBe(48000);
    expect(mp3SampleRate(192000)).toBe(48000);
    expect(mp3SampleRate(64000)).toBe(48000);
    expect(mp3SampleRate(37800)).toBe(32000);
    expect(mp3SampleRate(4000)).toBe(8000);
  });

  it('lists the bitrates of each MPEG version', () => {
    expect(mp3Bitrates(44100)).toEqual([
      32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
    ]);
    expect(mp3Bitrates(22050).at(-1)).toBe(160);
    expect(mp3Bitrates(8000).at(-1)).toBe(64);
  });

  it('picks the nearest bitrate the rate allows', () => {
    expect(mp3Bitrate(44100, 128)).toBe(128);
    expect(mp3Bitrate(44100, 8)).toBe(32);
    expect(mp3Bitrate(44100, 1000)).toBe(320);
    expect(mp3Bitrate(22050, 320)).toBe(160);
    expect(mp3Bitrate(11025, 128)).toBe(64);
    expect(mp3Bitrate(48000, 144)).toBe(128); // halfway between 128 and 160: the lower
  });
});

describe('frame headers', () => {
  it('reads an MPEG-1 header', () => {
    expect(readFrameHeader(frame(MPEG1_128, 417), 0)).toMatchObject({
      version: 1,
      bitrateKbps: 128,
      sampleRate: 44100,
      channels: 2,
      samples: 1152,
      size: 417,
      sideInfo: 32,
      protected: false,
    });
    // The padding bit adds one byte.
    expect(readFrameHeader(frame(MPEG1_128 | 0x200, 418), 0)?.size).toBe(418);
  });

  it('reads an MPEG-2 mono header', () => {
    expect(readFrameHeader(frame(MPEG2_64_MONO, 208), 0)).toMatchObject({
      version: 2,
      bitrateKbps: 64,
      sampleRate: 22050,
      channels: 1,
      samples: 576,
      size: 208,
      sideInfo: 9,
    });
  });

  it('refuses what is not a layer III frame', () => {
    expect(readFrameHeader(new Uint8Array([0xff, 0xfb, 0x90]), 0)).toBeNull();
    expect(readFrameHeader(frame(0x494433, 10), 0)).toBeNull(); // "ID3"
    expect(readFrameHeader(frame(0xfffd9064, 10), 0)).toBeNull(); // layer II
    expect(readFrameHeader(frame(0xfffbf064, 10), 0)).toBeNull(); // bad bitrate
    expect(readFrameHeader(frame(0xfffb9c64, 10), 0)).toBeNull(); // reserved rate
    expect(readFrameHeader(frame(0xffeb9064, 10), 0)).toBeNull(); // reserved version
  });

  it('lists the frames of one stream and stops at anything else', () => {
    const stream = new Uint8Array(417 * 3 + 10);
    stream.set(frame(MPEG1_128, 417), 0);
    stream.set(frame(MPEG1_128, 417), 417);
    stream.set(frame(MPEG1_128, 417), 834);
    stream.set([0x54, 0x41, 0x47], 1251); // a trailing "TAG"
    expect(listFrames(stream).map((entry) => entry.offset)).toEqual([0, 417, 834]);
    // A frame of another sample rate is not part of the stream.
    stream.set(frame(0xfffb9464, 10), 417);
    expect(listFrames(stream)).toHaveLength(1);
    // Nor is a frame cut short.
    expect(listFrames(frame(MPEG1_128, 400))).toEqual([]);
  });
});

describe('the tag frame', () => {
  it('computes CRC-16 as the LAME tag does', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0xbb3d);
    expect(crc16(new Uint8Array())).toBe(0);
  });

  const audio = new Uint8Array(417 * 10);
  for (let index = 0; index < 10; index += 1) {
    audio.set(frame(MPEG1_128, 417), index * 417);
    audio[index * 417 + 40] = index + 1; // something for the music CRC to see
  }

  it('describes a constant bitrate stream: frames, bytes, delay and padding', () => {
    const tag = makeStreamTag(audio, { samples: 10000, vbr: false, quality: null });
    expect(tag.length).toBe(417);
    const file = new Uint8Array(tag.length + audio.length);
    file.set(tag);
    file.set(audio, tag.length);
    expect(readMp3Stream(file)).toEqual({
      sampleRate: 44100,
      channels: 2,
      frames: 10,
      frameSamples: 11520,
      bitrates: [128],
      tag: {
        kind: 'Info',
        frames: 10,
        bytes: file.length,
        encoderDelay: 576,
        padding: 11520 - 576 - 10000,
        crcMatches: true,
        musicCrcMatches: true,
      },
    });
    // The seek table starts at the first audio frame and rises.
    const toc = tag.subarray(36 + 16, 36 + 116);
    expect(toc[0]).toBe(Math.floor((417 * 256) / file.length));
    expect([...toc].every((value, index) => index === 0 || value >= toc[index - 1]!)).toBe(true);
    expect(String.fromCharCode(...tag.subarray(36 + 120, 36 + 129))).toBe('LAME3.100');
  });

  it('is a variable bitrate "Xing" tag, in the smallest frame that holds it', () => {
    const tag = makeStreamTag(audio, { samples: 10000, vbr: true, quality: 2 });
    expect(String.fromCharCode(...tag.subarray(36, 40))).toBe('Xing');
    expect(readFrameHeader(tag, 0)?.bitrateKbps).toBe(64);
  });

  it('refuses output that is not whole frames, or more samples than the frames hold', () => {
    expect(() =>
      makeStreamTag(audio.subarray(0, 1000), { samples: 1, vbr: false, quality: null }),
    ).toThrow();
    expect(() => makeStreamTag(audio, { samples: 20000, vbr: false, quality: null })).toThrow(
      /does not match 20000 samples/,
    );
  });

  it('notices a tag frame that was changed', () => {
    const tag = makeStreamTag(audio, { samples: 10000, vbr: false, quality: null });
    const file = new Uint8Array(tag.length + audio.length);
    file.set(tag);
    file.set(audio, tag.length);
    file[60] = (file[60]! + 1) & 255;
    file[1000] = 99;
    expect(readMp3Stream(file)?.tag).toMatchObject({ crcMatches: false, musicCrcMatches: false });
    expect(readMp3Stream(new Uint8Array(10))).toBeNull();
  });
});
