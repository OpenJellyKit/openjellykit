/**
 * An Ogg Opus writer (RFC 3533 for the pages, RFC 7845 for how Opus sits in them). Pure: packets
 * in, file bytes out. Granule positions count 48 kHz samples whatever rate was encoded, as the
 * format requires, and include the encoder's pre-skip.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The CRC Ogg uses: polynomial 0x04c11db7, no reflection, initial value 0, no final xor. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index << 24;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function oggCrc(bytes: Uint8Array, crc = 0): number {
  let value = crc >>> 0;
  for (const byte of bytes) {
    value = ((value << 8) ^ (CRC_TABLE[((value >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0;
  }
  return value;
}

const OPUS_RATE = 48_000;
const MAX_SEGMENTS = 255;
const HEADER_BYTES = 27;
const FLAG_CONTINUED = 0x01;
const FLAG_FIRST = 0x02;
const FLAG_LAST = 0x04;

/** Writes the pages of one logical stream. */
export class OggStream {
  private readonly pages: Uint8Array[] = [];
  private sequence = 0;
  private lacing: number[] = [];
  private body: Uint8Array[] = [];
  private bodyBytes = 0;
  /** The granule of the last packet completed on the open page; -1 when none has. */
  private granule = -1;
  private continued = false;
  private first = true;
  private packetsOnPage = 0;

  constructor(private readonly serial: number) {}

  /** Packets that end on the page being filled. */
  get openPackets(): number {
    return this.packetsOnPage;
  }

  /** Adds one whole packet; `granule` is the stream's position once it has been decoded. */
  packet(data: Uint8Array, granule: number): void {
    let offset = 0;
    for (;;) {
      if (this.lacing.length === MAX_SEGMENTS) this.emit(false, offset > 0);
      const take = Math.min(data.length - offset, 255);
      this.lacing.push(take);
      if (take > 0) {
        this.body.push(data.subarray(offset, offset + take));
        this.bodyBytes += take;
      }
      offset += take;
      if (take < 255) break;
    }
    this.granule = granule;
    this.packetsOnPage += 1;
  }

  /** Closes the open page, so that the next packet starts a new one. */
  flush(): void {
    if (this.lacing.length > 0) this.emit(false, false);
  }

  /**
   * Closes the stream: the open page (or an empty one) is marked last. `finalGranule`, when
   * given, replaces the last page's position, which is how the end of the audio is trimmed.
   */
  end(finalGranule?: number): Uint8Array[] {
    if (finalGranule !== undefined && this.granule >= 0) this.granule = finalGranule;
    this.emit(true, false);
    return this.pages;
  }

  private emit(last: boolean, nextContinued: boolean): void {
    const page = new Uint8Array(HEADER_BYTES + this.lacing.length + this.bodyBytes);
    const view = new DataView(page.buffer);
    page.set([0x4f, 0x67, 0x67, 0x53]); // "OggS"
    page[4] = 0; // version
    page[5] =
      (this.continued ? FLAG_CONTINUED : 0) |
      (this.first ? FLAG_FIRST : 0) |
      (last ? FLAG_LAST : 0);
    if (this.granule < 0) {
      view.setUint32(6, 0xffffffff, true);
      view.setUint32(10, 0xffffffff, true);
    } else {
      view.setUint32(6, this.granule % 2 ** 32, true);
      view.setUint32(10, Math.floor(this.granule / 2 ** 32), true);
    }
    view.setUint32(14, this.serial >>> 0, true);
    view.setUint32(18, this.sequence, true);
    page[26] = this.lacing.length;
    page.set(this.lacing, HEADER_BYTES);
    let at = HEADER_BYTES + this.lacing.length;
    for (const piece of this.body) {
      page.set(piece, at);
      at += piece.length;
    }
    view.setUint32(22, oggCrc(page), true);
    this.pages.push(page);

    this.sequence += 1;
    this.lacing = [];
    this.body = [];
    this.bodyBytes = 0;
    this.granule = -1;
    this.packetsOnPage = 0;
    this.continued = nextContinued;
    this.first = false;
  }
}

const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** The identification header, channel mapping family 0 (mono or stereo). */
export function opusHead(channels: number, preSkip: number, inputRate: number): Uint8Array {
  const head = new Uint8Array(19);
  const view = new DataView(head.buffer);
  head.set(ascii(code`OpusHead`));
  head[8] = 1; // version
  head[9] = channels;
  view.setUint16(10, preSkip, true);
  view.setUint32(12, inputRate, true);
  view.setInt16(16, 0, true); // output gain
  head[18] = 0; // mapping family
  return head;
}

/** The comment header: a vendor string and no comments. */
export function opusTags(vendor: string): Uint8Array {
  const text = new TextEncoder().encode(vendor);
  const tags = new Uint8Array(8 + 4 + text.length + 4);
  const view = new DataView(tags.buffer);
  tags.set(ascii(code`OpusTags`));
  view.setUint32(8, text.length, true);
  tags.set(text, 12);
  view.setUint32(12 + text.length, 0, true);
  return tags;
}

/** The pre-skip an encoder reports in an identification header, or null if it is not one. */
export function preSkipOf(description: Uint8Array | undefined | null): number | null {
  if (!description || description.length < 19) return null;
  for (let index = 0; index < 8; index += 1) {
    if (description[index] !== code`OpusHead`.charCodeAt(index)) return null;
  }
  return (description[10] ?? 0) | ((description[11] ?? 0) << 8);
}

/** Samples per frame at 48 kHz for each of the 32 configurations (RFC 6716, section 3.1). */
function frameSamples(config: number): number {
  if (config < 12) return [480, 960, 1920, 2880][config % 4] ?? 960;
  if (config < 16) return config % 2 === 0 ? 480 : 960;
  return [120, 240, 480, 960][config % 4] ?? 960;
}

/** How many 48 kHz samples an Opus packet decodes to, read from its first byte or two. */
export function packetSamples(packet: Uint8Array): number {
  const toc = packet[0];
  if (toc === undefined) throw new ToolError(s.badPacket);
  const perFrame = frameSamples(toc >> 3);
  const kind = toc & 0x03;
  let frames: number;
  if (kind === 0) frames = 1;
  else if (kind === 3) {
    const count = packet[1];
    if (count === undefined) throw new ToolError(s.badPacket);
    frames = count & 0x3f;
  } else frames = 2;
  const total = perFrame * frames;
  // A packet holds at least one frame and at most 120 ms.
  if (total === 0 || total > 5760) throw new ToolError(s.badPacket);
  return total;
}

export type OggOpusInput = {
  packets: readonly Uint8Array[];
  channels: number;
  preSkip: number;
  /** The rate the audio had before encoding; stored for information only. */
  inputRate: number;
  /** Samples of real audio at 48 kHz: everything after this is padding, trimmed on playback. */
  samples: number;
  serial: number;
  vendor: string;
};

/** About a second of audio per page, so players can seek without reading far. */
const PAGE_SAMPLES = OPUS_RATE;

/** A complete Ogg Opus file, as the pages in order. */
export function writeOggOpus(input: OggOpusInput): Uint8Array[] {
  if (input.channels !== 1 && input.channels !== 2) throw new ToolError(s.badChannels);
  const stream = new OggStream(input.serial);
  stream.packet(opusHead(input.channels, input.preSkip, input.inputRate), 0);
  stream.flush();
  stream.packet(opusTags(input.vendor), 0);
  stream.flush();
  const durations = input.packets.map(packetSamples);
  const held = durations.reduce((sum, samples) => sum + samples, 0);
  // The last page ends where the real audio does, never beyond what the packets hold.
  const end = Math.min(held, input.preSkip + input.samples);
  // Positions count every decoded sample, the pre-skip among them: the encoder's start-up delay
  // is in the first packets, and players drop it from what the positions say.
  let position = 0;
  let pageStart = 0;
  for (const [index, packet] of input.packets.entries()) {
    // Packets that start at or after the end hold only padding. Leaving them out keeps the end
    // trim within the last packet (RFC 7845, 4.4) and the last position after the one before
    // it; players do not trim further than that, and would play the padding.
    if (position >= end) break;
    if (position - pageStart >= PAGE_SAMPLES && stream.openPackets > 0) {
      stream.flush();
      pageStart = position;
    }
    position += durations[index] ?? 0;
    stream.packet(packet, position);
  }
  return stream.end(end);
}
