import { describe, expect, it } from 'vitest';
import { MAX_DECODED_BYTES } from '@/engines/audio-buffer';
import { isToolError } from '@/lib/errors';
import {
  checkEncodeBudget,
  downmixToStereo,
  encodeRate,
  kilohertz,
  mixChannels,
  outputName,
  rateNote,
  samplesAt48,
  settingsFrom,
  wavRate,
} from './logic';
import {
  oggCrc,
  OggStream,
  opusHead,
  opusTags,
  packetSamples,
  preSkipOf,
  writeOggOpus,
} from './ogg';
import meta from './meta';
import { s } from './strings';

/** A bit-at-a-time CRC, written from the definition, to check the table-driven one against. */
function slowCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
      crc >>>= 0;
    }
  }
  return crc >>> 0;
}

type Page = {
  flags: number;
  granule: bigint;
  serial: number;
  sequence: number;
  crc: number;
  lacing: number[];
  body: Uint8Array;
};

/** An independent reader of Ogg pages, checking each one's CRC. */
function readPages(file: Uint8Array): Page[] {
  const pages: Page[] = [];
  let at = 0;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  while (at < file.length) {
    expect(String.fromCharCode(...file.subarray(at, at + 4))).toBe('OggS');
    expect(file[at + 4]).toBe(0);
    const count = file[at + 26] ?? 0;
    const lacing = [...file.subarray(at + 27, at + 27 + count)];
    const size = lacing.reduce((sum, value) => sum + value, 0);
    const end = at + 27 + count + size;
    const page = file.slice(at, end);
    const crc = view.getUint32(at + 22, true);
    page.fill(0, 22, 26);
    expect(slowCrc(page)).toBe(crc);
    pages.push({
      flags: file[at + 5] ?? -1,
      granule: view.getBigInt64(at + 6, true),
      serial: view.getUint32(at + 14, true),
      sequence: view.getUint32(at + 18, true),
      crc,
      lacing,
      body: file.slice(at + 27 + count, end),
    });
    at = end;
  }
  return pages;
}

/** The packets of a stream, joined across pages from the lacing values. */
function readPackets(pages: Page[]): Uint8Array[] {
  const packets: Uint8Array[] = [];
  let current: number[] = [];
  for (const page of pages) {
    let at = 0;
    for (const value of page.lacing) {
      current.push(...page.body.subarray(at, at + value));
      at += value;
      if (value < 255) {
        packets.push(Uint8Array.from(current));
        current = [];
      }
    }
  }
  return packets;
}

const join = (pieces: Uint8Array[]) => {
  const out = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
};

const bytes = (...values: number[]) => Uint8Array.from(values);
/** A 20 ms CELT fullband packet (configuration 31, one frame) of a given size. */
const celt20 = (size: number) => {
  const packet = new Uint8Array(size);
  packet[0] = 0xf8;
  return packet;
};

describe('oggCrc', () => {
  it('gives the published check value for "123456789"', () => {
    expect(oggCrc(new TextEncoder().encode('123456789'))).toBe(0x89a1897f);
  });

  it('is 0 for nothing and agrees with the bitwise definition on any bytes', () => {
    expect(oggCrc(new Uint8Array(0))).toBe(0);
    const data = Uint8Array.from({ length: 4096 }, (_, i) => (i * 7919 + (i >> 3)) & 0xff);
    expect(oggCrc(data)).toBe(slowCrc(data));
    expect(oggCrc(bytes(0xff, 0xff, 0xff, 0xff))).toBe(slowCrc(bytes(0xff, 0xff, 0xff, 0xff)));
  });
});

describe('opusHead and opusTags', () => {
  it('writes the identification header byte for byte (RFC 7845, 5.1)', () => {
    expect([...opusHead(2, 312, 44_100)]).toEqual([
      0x4f,
      0x70,
      0x75,
      0x73,
      0x48,
      0x65,
      0x61,
      0x64, // OpusHead
      1, // version
      2, // channels
      0x38,
      0x01, // pre-skip 312
      0x44,
      0xac,
      0x00,
      0x00, // 44100
      0,
      0, // gain
      0, // mapping family
    ]);
    expect([...opusHead(1, 0, 48_000).subarray(9, 16)]).toEqual([1, 0, 0, 0x80, 0xbb, 0, 0]);
  });

  it('writes the comment header with a UTF-8 vendor and no comments', () => {
    const tags = opusTags('é1');
    expect(String.fromCharCode(...tags.subarray(0, 8))).toBe('OpusTags');
    expect([...tags.subarray(8)]).toEqual([3, 0, 0, 0, 0xc3, 0xa9, 0x31, 0, 0, 0, 0]);
  });

  it('reads the pre-skip back from a header, and refuses anything else', () => {
    expect(preSkipOf(opusHead(2, 3840, 48_000))).toBe(3840);
    expect(preSkipOf(opusHead(1, 0, 8000))).toBe(0);
    expect(preSkipOf(undefined)).toBeNull();
    expect(preSkipOf(new Uint8Array(19))).toBeNull();
    expect(preSkipOf(opusHead(2, 312, 48_000).subarray(0, 18))).toBeNull();
  });
});

describe('packetSamples', () => {
  it('reads the frame length of every mode from the TOC byte', () => {
    // SILK 10, 20, 40, 60 ms
    expect([0, 1, 2, 3].map((c) => packetSamples(bytes(c << 3)))).toEqual([480, 960, 1920, 2880]);
    // Hybrid 10, 20 ms
    expect([12, 13, 14, 15].map((c) => packetSamples(bytes(c << 3)))).toEqual([480, 960, 480, 960]);
    // CELT 2.5, 5, 10, 20 ms
    expect([28, 29, 30, 31].map((c) => packetSamples(bytes(c << 3)))).toEqual([120, 240, 480, 960]);
  });

  it('counts the frames of codes 1, 2 and 3', () => {
    expect(packetSamples(bytes((31 << 3) | 1, 0))).toBe(1920);
    expect(packetSamples(bytes((31 << 3) | 2, 0))).toBe(1920);
    expect(packetSamples(bytes((31 << 3) | 3, 6))).toBe(5760);
    // The two flag bits above the count are ignored.
    expect(packetSamples(bytes((28 << 3) | 3, 0xc0 | 48))).toBe(5760);
  });

  it('refuses empty packets, zero frames and more than 120 ms', () => {
    const message = (packet: Uint8Array) => {
      try {
        packetSamples(packet);
        return null;
      } catch (error) {
        return isToolError(error) ? error.message : 'not a ToolError';
      }
    };
    expect(message(new Uint8Array(0))).toBe(s.badPacket);
    expect(message(bytes((31 << 3) | 3))).toBe(s.badPacket);
    expect(message(bytes((31 << 3) | 3, 0))).toBe(s.badPacket);
    expect(message(bytes((31 << 3) | 3, 7))).toBe(s.badPacket);
    expect(message(bytes((3 << 3) | 3, 3))).toBe(s.badPacket);
  });
});

describe('OggStream', () => {
  it('laces packets of 0, 254, 255 and 600 bytes', () => {
    const stream = new OggStream(7);
    stream.packet(new Uint8Array(0), 1);
    stream.packet(new Uint8Array(254), 2);
    stream.packet(new Uint8Array(255), 3);
    stream.packet(new Uint8Array(600), 4);
    const [page] = readPages(join(stream.end()));
    expect(page?.lacing).toEqual([0, 254, 255, 0, 255, 255, 90]);
    expect(page?.flags).toBe(0x02 | 0x04);
    expect(page?.granule).toBe(4n);
    expect(page?.serial).toBe(7);
  });

  it('carries a packet over pages, with -1 where no packet ends', () => {
    const big = Uint8Array.from({ length: 255 * 255 * 2 + 10 }, (_, i) => i & 0xff);
    const stream = new OggStream(0xfffffffe);
    stream.packet(bytes(1, 2, 3), 0);
    stream.flush();
    stream.packet(big, 960);
    stream.packet(bytes(9), 1920);
    const pages = readPages(join(stream.end()));
    expect(pages.map((p) => p.sequence)).toEqual([0, 1, 2, 3]);
    expect(pages.map((p) => p.flags)).toEqual([0x02, 0x00, 0x01, 0x01 | 0x04]);
    expect(pages.map((p) => p.granule)).toEqual([0n, -1n, -1n, 1920n]);
    expect(pages[1]?.lacing.length).toBe(255);
    expect(pages[3]?.lacing).toEqual([10, 1]);
    expect(pages.every((p) => p.serial === 0xfffffffe)).toBe(true);
    const packets = readPackets(pages);
    expect(packets).toHaveLength(3);
    expect(packets[1]).toEqual(big);
    expect(packets[2]).toEqual(bytes(9));
  });

  it('starts a new page when a page is full exactly at the end of a packet', () => {
    const stream = new OggStream(1);
    stream.packet(new Uint8Array(255 * 254), 5); // 254 values of 255 and a 0: full
    stream.packet(bytes(4), 6);
    const pages = readPages(join(stream.end()));
    expect(pages.map((p) => [p.flags, p.granule, p.lacing.length])).toEqual([
      [0x02, 5n, 255],
      [0x04, 6n, 1],
    ]);
  });

  it('writes 64-bit granule positions and an empty last page when nothing is open', () => {
    const stream = new OggStream(1);
    stream.packet(bytes(1), 2 ** 33 + 5);
    stream.flush();
    const pages = readPages(join(stream.end()));
    expect(pages[0]?.granule).toBe(2n ** 33n + 5n);
    expect(pages[1]).toMatchObject({ flags: 0x04, granule: -1n, lacing: [] });
  });
});

describe('writeOggOpus', () => {
  const file = (packets: Uint8Array[], samples: number, preSkip = 312, channels = 2) =>
    readPages(
      join(
        writeOggOpus({
          packets,
          channels,
          preSkip,
          inputRate: 44_100,
          samples,
          serial: 0x1234,
          vendor: 'test',
        }),
      ),
    );

  it('puts each header on a page of its own, then the audio, with RFC 7845 positions', () => {
    // 2 seconds of audio at 48 kHz, plus the pre-skip and the flush padding: 103 packets, of
    // which 101 reach past the pre-skip and the audio. Positions count the pre-skip's samples as
    // decoded ones; only the last page trims.
    const packets = Array.from({ length: 103 }, () => celt20(100));
    const pages = file(packets, 96_000);
    expect(pages[0]?.flags).toBe(0x02);
    expect(pages[0]?.granule).toBe(0n);
    expect(readPackets([pages[0] as Page])[0]).toEqual(opusHead(2, 312, 44_100));
    expect(pages[1]?.granule).toBe(0n);
    expect(String.fromCharCode(...(pages[1]?.body.subarray(0, 8) ?? []))).toBe('OpusTags');
    const audio = pages.slice(2);
    // About a second per page: 50 packets, 50 packets, then the rest.
    expect(audio.map((p) => p.lacing.length)).toEqual([50, 50, 1]);
    expect(audio.map((p) => p.granule)).toEqual([48_000n, 96_000n, 312n + 96_000n]);
    expect(audio.map((p) => p.flags)).toEqual([0, 0, 0x04]);
    expect(pages.map((p) => p.sequence)).toEqual([0, 1, 2, 3, 4]);
    expect(readPackets(audio)).toEqual(packets.slice(0, 101));
  });

  it('trims the end to the real length, never past what the packets hold', () => {
    const packets = Array.from({ length: 3 }, () => celt20(10));
    const trimmed = file(packets, 1000);
    expect(trimmed.at(-1)?.granule).toBe(1312n);
    expect(readPackets(trimmed.slice(2))).toHaveLength(2);
    // Packets that fall short of pre-skip plus audio end where the packets do.
    expect(file(packets, 5000).at(-1)?.granule).toBe(2880n);
  });

  it('leaves out packets of padding alone, so the end trim stays within the last packet', () => {
    // 1.99 s at 48 kHz: libopus itself writes 100 packets and a last position of 95 832 (pre-skip
    // 312). An encoder flushed with 20 ms of silence hands back a 101st, all padding; kept, it
    // would sit alone on the last page, below the page before it, and players would play it.
    const pages = file(
      Array.from({ length: 101 }, () => celt20(100)),
      95_520,
    );
    const audio = pages.slice(2);
    expect(audio.map((p) => p.lacing.length)).toEqual([50, 50]);
    expect(audio.map((p) => p.granule)).toEqual([48_000n, 95_832n]);
    expect(audio.map((p) => p.flags)).toEqual([0, 0x04]);
    // Every length: the end trim (RFC 7845, 4.4) is never more than the last packet's 960.
    for (let samples = 90_000; samples < 100_000; samples += 37) {
      const written = file(
        Array.from({ length: 106 }, () => celt20(20)),
        samples,
      ).slice(2);
      const decoded = readPackets(written).length * 960;
      const granules = written.map((p) => Number(p.granule));
      const last = granules.at(-1) ?? 0;
      expect(last).toBe(312 + samples);
      expect(decoded - last).toBeGreaterThanOrEqual(0);
      expect(decoded - last).toBeLessThan(960);
      expect(last).toBeGreaterThanOrEqual(granules.at(-2) ?? 0);
    }
  });

  it('counts 48 kHz samples whatever the packet durations', () => {
    const packets = [bytes(28 << 3), bytes((31 << 3) | 3, 6), bytes(1 << 3)];
    expect(file(packets, 10_000, 0, 1).at(-1)?.granule).toBe(120n + 5760n + 960n);
  });

  it('refuses more than two channels and malformed packets', () => {
    expect(() => file([celt20(5)], 10, 312, 6)).toThrow(s.badChannels);
    expect(() => file([new Uint8Array(0)], 10)).toThrow(s.badPacket);
  });
});

describe('encodeRate', () => {
  const all = [48_000, 24_000, 16_000, 12_000, 8000];
  it('keeps 48 kHz, when the browser takes it', () => {
    expect(encodeRate(48_000, all)).toBe(48_000);
    expect(encodeRate(48_000, [])).toBe(48_000);
  });

  it('resamples everything else to 48 kHz, the lower Opus rates too', () => {
    // At 8 to 24 kHz Chromium reports the pre-skip in samples at that rate, not at 48 kHz.
    for (const rate of [24_000, 16_000, 12_000, 8000, 44_100, 22_050, 11_025, 32_000, 96_000]) {
      expect(encodeRate(rate, all)).toBe(48_000);
    }
  });

  it('says which will happen', () => {
    expect(kilohertz(44_100)).toBe('44.1 kHz');
    expect(kilohertz(22_050)).toBe('22.05 kHz');
    expect(rateNote(44_100, all)).toBe(s.rateResampled('44.1 kHz'));
    expect(rateNote(16_000, all)).toBe(s.rateResampled('16 kHz'));
    expect(rateNote(48_000, all)).toBe(s.rateKept('48 kHz'));
  });
});

describe('the length limit on the page', () => {
  /** Whole minutes of `channels` at `rate` that fit the decoder's budget of 32-bit samples. */
  const minutes = (channels: number, rate: number) =>
    Math.floor(MAX_DECODED_BYTES / (4 * channels * rate) / 60);
  const answer = meta.faq?.find((item) => item.q === 'Is there a length limit?')?.a ?? '';

  it('states the figures the budget gives, for every channel layout it covers', () => {
    // Stereo and mono are held to the budget at 48 kHz, where they are encoded; surround and
    // rates above 48 kHz are held at their decoded size first, before the mix and the resampling.
    expect(answer).toContain(
      `about ${minutes(2, 48_000)} minutes of stereo or ${minutes(1, 48_000)} minutes of mono`,
    );
    expect(answer).toContain(
      `about ${minutes(6, 48_000)} minutes of 5.1 and ${minutes(8, 48_000)} of 7.1 at 48 kHz`,
    );
    expect(answer).toContain(`about ${minutes(2, 96_000)} minutes of stereo at 96 kHz`);
    expect(answer).toContain(`files up to ${(meta.limits?.maxInputBytes ?? 0) / 2 ** 20} MB`);
  });

  it('holds stereo and mono to the 48 kHz figures whatever rate they arrive at', () => {
    const fits = (seconds: number, rate: number, channels: number) => {
      try {
        checkEncodeBudget(Math.round(seconds * rate), rate, 48_000, channels);
        return true;
      } catch {
        return false;
      }
    };
    for (const rate of [44_100, 48_000]) {
      expect(fits(minutes(2, 48_000) * 60, rate, 2)).toBe(true);
      expect(fits((minutes(2, 48_000) + 1) * 60, rate, 2)).toBe(false);
      expect(fits(minutes(1, 48_000) * 60, rate, 1)).toBe(true);
      expect(fits((minutes(1, 48_000) + 1) * 60, rate, 1)).toBe(false);
    }
  });
});

describe('checkEncodeBudget', () => {
  it('counts the samples at the rate they are encoded at, not the rate they came in at', () => {
    // Two hours of 8 kHz mono decode to 230 MB, within the budget; at 48 kHz they are 1.4 GB.
    const frames = 2 * 3600 * 8000;
    expect(() => checkEncodeBudget(frames, 8000, 8000, 1)).not.toThrow();
    expect(() => checkEncodeBudget(frames, 8000, 48_000, 1)).toThrow(/too long/);
    // 20 minutes of 44.1 kHz stereo are within it at 48 kHz too; 25 minutes are not.
    expect(() => checkEncodeBudget(20 * 60 * 44_100, 44_100, 48_000, 2)).not.toThrow();
    expect(() => checkEncodeBudget(25 * 60 * 44_100, 44_100, 48_000, 2)).toThrow(/too long/);
  });
});

describe('channels', () => {
  const pcm = (...channels: number[][]) => ({
    sampleRate: 48_000,
    channels: channels.map((c) => Float32Array.from(c)),
  });

  it('keeps mono and stereo as they are', () => {
    expect(mixChannels(pcm([0.5]), 'keep').channels).toHaveLength(1);
    expect(mixChannels(pcm([0.5], [0.25]), 'keep').channels).toHaveLength(2);
  });

  it('averages to mono and copies mono to both sides', () => {
    expect([...(mixChannels(pcm([0.5, 1], [0.25, 0]), 'mono').channels[0] ?? [])]).toEqual([
      0.375, 0.5,
    ]);
    const stereo = mixChannels(pcm([0.5, -1]), 'stereo');
    expect(stereo.channels.map((c) => [...c])).toEqual([
      [0.5, -1],
      [0.5, -1],
    ]);
  });

  it('mixes 5.1 down with Web Audio’s weights over their sum, leaving out the LFE', () => {
    const norm = 1 / (1 + 2 * Math.SQRT1_2);
    const [left, right] = downmixToStereo(pcm([1], [0], [0.5], [1], [0.25], [0]).channels);
    expect(left?.[0]).toBeCloseTo((1 + Math.SQRT1_2 * 0.75) * norm, 6);
    expect(right?.[0]).toBeCloseTo(Math.SQRT1_2 * 0.5 * norm, 6);
    expect(mixChannels(pcm([1], [0], [0.5], [1], [0.25], [0]), 'keep').channels).toHaveLength(2);
  });

  it('never takes a full-scale multi-channel source past full scale', () => {
    const sine = Array.from({ length: 480 }, (_, i) => Math.sin((i / 48) * 2 * Math.PI));
    const silent = sine.map(() => 0);
    const peak = (audio: { channels: Float32Array[] }) =>
      Math.max(...audio.channels.flatMap((c) => [...c].map(Math.abs)));
    // 5.1 with the same full-scale sine in L, C and SL (and in R, C and SR for the right).
    const six = pcm(sine, sine, sine, silent, sine, sine);
    expect(peak(mixChannels(six, 'keep'))).toBeCloseTo(1, 5);
    expect(peak(mixChannels(six, 'mono'))).toBeCloseTo(1, 5);
    const eight = pcm(sine, sine, sine, silent, sine, sine, sine, sine);
    expect(peak(mixChannels(eight, 'stereo'))).toBeCloseTo(1, 5);
    const quad = pcm(sine, sine, sine, sine);
    expect(peak(mixChannels(quad, 'keep'))).toBeCloseTo(1, 5);
  });

  it('mixes 7.1 down like 5.1 with both surround pairs, keeping the centre dialogue', () => {
    const [left, right] = downmixToStereo(
      pcm([0.1], [0.2], [0.5], [1], [0.25], [0], [0], [0.125]).channels,
    );
    const norm = 1 / (1 + 3 * Math.SQRT1_2);
    expect(left?.[0]).toBeCloseTo((0.1 + Math.SQRT1_2 * 0.75) * norm, 6);
    expect(right?.[0]).toBeCloseTo((0.2 + Math.SQRT1_2 * 0.625) * norm, 6);
  });

  it('mixes quad as half of front plus back, and keeps the front pair of other layouts', () => {
    const [left, right] = downmixToStereo(pcm([1], [0.5], [0], [0.5]).channels);
    expect([left?.[0], right?.[0]]).toEqual([0.5, 0.5]);
    const three = downmixToStereo(pcm([0.1], [0.2], [0.9]).channels);
    expect(three.map((c) => c[0])).toEqual([Math.fround(0.1), Math.fround(0.2)]);
    expect(mixChannels(pcm([1], [0.5], [0], [0.5]), 'mono').channels[0]?.[0]).toBe(0.5);
  });
});

describe('wavRate', () => {
  function wav(rate: number, extra = 0): Uint8Array {
    const out = new Uint8Array(44 + extra + 8);
    const view = new DataView(out.buffer);
    out.set(new TextEncoder().encode('RIFF'), 0);
    out.set(new TextEncoder().encode('WAVE'), 8);
    let at = 12;
    if (extra) {
      out.set(new TextEncoder().encode('LIST'), at);
      view.setUint32(at + 4, extra, true);
      at += 8 + extra + (extra % 2);
    }
    out.set(new TextEncoder().encode('fmt '), at);
    view.setUint32(at + 4, 16, true);
    view.setUint32(at + 12, rate, true);
    return out;
  }

  it('reads the rate, after other chunks too', () => {
    expect(wavRate(wav(44_100))).toBe(44_100);
    expect(wavRate(wav(8000, 7))).toBe(8000);
  });

  it('returns null for anything else', () => {
    expect(wavRate(new Uint8Array(0))).toBeNull();
    expect(wavRate(new TextEncoder().encode('RIFF....AVI LIST'))).toBeNull();
    expect(wavRate(wav(0))).toBeNull();
    // A chunk size that lies about its length ends the search instead of reading past the end.
    const lying = wav(8000, 4);
    new DataView(lying.buffer).setUint32(16, 0xfffffff0, true);
    expect(wavRate(lying)).toBeNull();
  });
});

describe('names and settings', () => {
  it('names the output after the input', () => {
    expect(outputName('song.mp3', 'ogg')).toBe('song.opus');
    expect(outputName('talk.final.wav', 'webm')).toBe('talk.final.webm');
    expect(outputName('voice.OPUS', 'ogg')).toBe('voice-converted.opus');
    expect(outputName('clip.webm', 'webm')).toBe('clip-converted.webm');
    expect(outputName('clip.webm', 'ogg')).toBe('clip.opus');
    expect(outputName('ünïcødé 🎵.flac', 'ogg')).toBe('ünïcødé 🎵.opus');
  });

  it('turns options into encoder settings', () => {
    expect(settingsFrom({ bitrate: '32', channels: 'mono', container: 'webm' }, -1)).toEqual({
      bitrate: 32_000,
      channels: 'mono',
      container: 'webm',
      serial: 0xffffffff,
    });
  });

  it('converts frames to 48 kHz samples', () => {
    expect(samplesAt48(8000, 8000)).toBe(48_000);
    expect(samplesAt48(44_100, 44_100)).toBe(48_000);
    expect(samplesAt48(1, 16_000)).toBe(3);
    expect(samplesAt48(0, 48_000)).toBe(0);
  });
});
