/**
 * Writing the length into a WebM that a MediaRecorder made. Recorders write as they go, so their
 * files say nothing about their length: players then show no duration and cannot seek well.
 * This adds (or corrects) the Segment Info's Duration. Pure.
 */

const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const SEEK_HEAD = 0x114d9b74;
const CLUSTER = 0x1f43b675;
const TIMECODE_SCALE = 0x2ad7b1;
const DURATION = 0x4489;

type Vint = { length: number; value: number; unknown: boolean };

/** An element ID: its length comes from the first byte, and the marker bit is kept. */
function readId(bytes: Uint8Array, at: number): Vint | null {
  const first = bytes[at];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23;
  if (length > 4 || at + length > bytes.length) return null;
  let value = 0;
  for (let i = 0; i < length; i += 1) value = value * 256 + (bytes[at + i] as number);
  return { length, value, unknown: false };
}

/** A size: the marker bit dropped; all ones means "unknown" (a stream still being written). */
function readSize(bytes: Uint8Array, at: number): Vint | null {
  const first = bytes[at];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23;
  if (at + length > bytes.length) return null;
  let value = first & (0xff >> length);
  let ones = value === 0xff >> length;
  for (let i = 1; i < length; i += 1) {
    const byte = bytes[at + i] as number;
    value = value * 256 + byte;
    if (byte !== 0xff) ones = false;
  }
  return { length, value, unknown: ones };
}

/** A size written in `length` bytes, or null if it does not fit (all ones is reserved). */
function writeSize(value: number, length: number): Uint8Array | null {
  if (length < 1 || length > 8 || value >= 2 ** (7 * length) - 1) return null;
  const out = new Uint8Array(length);
  let rest = value;
  for (let i = length - 1; i >= 0; i -= 1) {
    out[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  out[0] = (out[0] as number) | (0x80 >> (length - 1));
  return out;
}

function minimalSize(value: number): Uint8Array {
  for (let length = 1; length <= 8; length += 1) {
    const written = writeSize(value, length);
    if (written) return written;
  }
  throw new RangeError('size');
}

function readUint(bytes: Uint8Array, at: number, length: number): number {
  let value = 0;
  for (let i = 0; i < length; i += 1) value = value * 256 + (bytes[at + i] as number);
  return value;
}

type Element = { id: number; start: number; dataStart: number; size: Vint };

function elementAt(bytes: Uint8Array, at: number): Element | null {
  const id = readId(bytes, at);
  if (!id) return null;
  const size = readSize(bytes, at + id.length);
  if (!size) return null;
  return { id: id.value, start: at, dataStart: at + id.length + size.length, size };
}

function float64(value: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return out;
}

/**
 * The file with its Duration set to `seconds`, or null when it cannot be done safely: not a WebM,
 * no Segment Info before the first Cluster, or an index (SeekHead) whose positions would move.
 * An existing Duration is overwritten in place; otherwise one is added to the Info, which shifts
 * the clusters after it (recorders write no index pointing at them).
 */
export function setWebmDuration(bytes: Uint8Array, seconds: number): Uint8Array | null {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return null;
  const header = elementAt(bytes, 0);
  if (!header || header.id !== EBML || header.size.unknown) return null;
  const segment = elementAt(bytes, header.dataStart + header.size.value);
  if (!segment || segment.id !== SEGMENT) return null;

  let at = segment.dataStart;
  let info: Element | null = null;
  while (at < bytes.length) {
    const child = elementAt(bytes, at);
    if (!child) return null;
    if (child.id === SEEK_HEAD) return null;
    if (child.id === CLUSTER) break;
    if (child.id === INFO) {
      info = child;
      break;
    }
    if (child.size.unknown) return null;
    at = child.dataStart + child.size.value;
  }
  if (!info || info.size.unknown) return null;

  const infoEnd = info.dataStart + info.size.value;
  if (infoEnd > bytes.length) return null;
  let scale = 1_000_000;
  let duration: Element | null = null;
  for (let pos = info.dataStart; pos < infoEnd;) {
    const child = elementAt(bytes, pos);
    if (!child || child.size.unknown) return null;
    if (child.id === TIMECODE_SCALE && child.size.value >= 1 && child.size.value <= 8) {
      scale = readUint(bytes, child.dataStart, child.size.value) || scale;
    }
    if (child.id === DURATION) duration = child;
    pos = child.dataStart + child.size.value;
  }
  const ticks = (seconds * 1e9) / scale;

  if (duration) {
    const out = bytes.slice();
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    if (duration.size.value === 8) view.setFloat64(duration.dataStart, ticks);
    else if (duration.size.value === 4) view.setFloat32(duration.dataStart, ticks);
    else return null;
    return out;
  }

  // Duration: ID 0x4489, size 8, a 64-bit float.
  const added = new Uint8Array([0x44, 0x89, 0x88, ...float64(ticks)]);
  const payload = info.size.value + added.length;
  const infoIdLength = info.dataStart - info.size.length - info.start;
  const infoSize = writeSize(payload, info.size.length) ?? minimalSize(payload);
  const growth = added.length + (infoSize.length - info.size.length);

  let segmentSize: Uint8Array | null = null;
  if (!segment.size.unknown) {
    segmentSize = writeSize(segment.size.value + growth, segment.size.length);
    if (!segmentSize) return null;
  }

  const out = new Uint8Array(bytes.length + growth);
  let write = 0;
  const put = (part: Uint8Array) => {
    out.set(part, write);
    write += part.length;
  };
  if (segmentSize) {
    const sizeAt = segment.dataStart - segment.size.length;
    put(bytes.subarray(0, sizeAt));
    put(segmentSize);
    put(bytes.subarray(segment.dataStart, info.start));
  } else {
    put(bytes.subarray(0, info.start));
  }
  put(bytes.subarray(info.start, info.start + infoIdLength));
  put(infoSize);
  put(bytes.subarray(info.dataStart, infoEnd));
  put(added);
  put(bytes.subarray(infoEnd));
  return out;
}
