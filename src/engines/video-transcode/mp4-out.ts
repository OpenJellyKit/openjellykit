/**
 * Finishing what mp4-muxer writes: collect its output in pieces (no doubling buffer), add an edit
 * list to each track so a cut starts exactly where it should, and move the index (`moov`) in
 * front of the media so the file plays while it loads. Pure byte work, tested in Node.
 */
import type { EditTiming } from './timeline';

/**
 * A growing file held as pieces, written to by position. mp4-muxer's StreamTarget appends, then
 * goes back once to fill in the size of the media box; both land here.
 */
export class PieceWriter {
  private pieces: Uint8Array[] = [];
  private starts: number[] = [];
  length = 0;

  write(data: Uint8Array, position: number): void {
    if (position > this.length) this.append(new Uint8Array(position - this.length));
    let pos = position;
    let rest = data;
    while (rest.length > 0 && pos < this.length) {
      const index = this.pieceAt(pos);
      const piece = this.pieces[index];
      const start = this.starts[index] ?? 0;
      if (!piece) break;
      const offset = pos - start;
      const count = Math.min(piece.length - offset, rest.length);
      piece.set(rest.subarray(0, count), offset);
      rest = rest.subarray(count);
      pos += count;
    }
    if (rest.length > 0) this.append(rest);
  }

  /** A copy of `length` bytes from `position`. */
  read(position: number, length: number): Uint8Array {
    const out = new Uint8Array(Math.max(0, Math.min(length, this.length - position)));
    let done = 0;
    while (done < out.length) {
      const pos = position + done;
      const index = this.pieceAt(pos);
      const piece = this.pieces[index];
      if (!piece) break;
      const offset = pos - (this.starts[index] ?? 0);
      const count = Math.min(piece.length - offset, out.length - done);
      out.set(piece.subarray(offset, offset + count), done);
      done += count;
    }
    return out;
  }

  /** The bytes from `from` to `to` as views on the pieces (no copy). */
  slices(from: number, to: number): Uint8Array[] {
    const out: Uint8Array[] = [];
    let pos = from;
    while (pos < to) {
      const index = this.pieceAt(pos);
      const piece = this.pieces[index];
      if (!piece) break;
      const offset = pos - (this.starts[index] ?? 0);
      const count = Math.min(piece.length - offset, to - pos);
      out.push(piece.subarray(offset, offset + count));
      pos += count;
    }
    return out;
  }

  private append(data: Uint8Array): void {
    this.pieces.push(data);
    this.starts.push(this.length);
    this.length += data.length;
  }

  private pieceAt(position: number): number {
    let low = 0;
    let high = this.starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if ((this.starts[mid] ?? 0) <= position) low = mid;
      else high = mid - 1;
    }
    return low;
  }
}

type BoxRef = { type: string; start: number; size: number; header: number };

function u32(bytes: Uint8Array, at: number): number {
  return (
    (((bytes[at] ?? 0) << 24) |
      ((bytes[at + 1] ?? 0) << 16) |
      ((bytes[at + 2] ?? 0) << 8) |
      (bytes[at + 3] ?? 0)) >>>
    0
  );
}

function u64(bytes: Uint8Array, at: number): number {
  return u32(bytes, at) * 2 ** 32 + u32(bytes, at + 4);
}

function setU32(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = (value >>> 24) & 0xff;
  bytes[at + 1] = (value >>> 16) & 0xff;
  bytes[at + 2] = (value >>> 8) & 0xff;
  bytes[at + 3] = value & 0xff;
}

function setU64(bytes: Uint8Array, at: number, value: number): void {
  setU32(bytes, at, Math.floor(value / 2 ** 32));
  setU32(bytes, at + 4, value % 2 ** 32);
}

function typeAt(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(
    bytes[at] ?? 0,
    bytes[at + 1] ?? 0,
    bytes[at + 2] ?? 0,
    bytes[at + 3] ?? 0,
  );
}

/** The boxes in `bytes[from, to)`. Stops at anything malformed. */
export function listBoxes(bytes: Uint8Array, from: number, to: number): BoxRef[] {
  const out: BoxRef[] = [];
  let pos = from;
  while (pos + 8 <= to) {
    let size = u32(bytes, pos);
    let header = 8;
    if (size === 1) {
      if (pos + 16 > to) break;
      size = u64(bytes, pos + 8);
      header = 16;
    } else if (size === 0) size = to - pos;
    if (size < header || pos + size > to) break;
    out.push({ type: typeAt(bytes, pos + 4), start: pos, size, header });
    pos += size;
  }
  return out;
}

function child(bytes: Uint8Array, parent: BoxRef, type: string): BoxRef | undefined {
  return listBoxes(bytes, parent.start + parent.header, parent.start + parent.size).find(
    (b) => b.type === type,
  );
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const size = 8 + parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  setU32(out, 0, size);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  let at = 8;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** An `edts` box holding an `elst` for an edit: optional empty stretch, then the media. */
export function editBox(
  edit: EditTiming,
  movieTimescale: number,
  mediaTimescale: number,
): Uint8Array {
  const entries: [duration: number, mediaTime: number][] = [];
  if (edit.empty > 0) entries.push([Math.round(edit.empty * movieTimescale), -1]);
  entries.push([
    Math.round(edit.duration * movieTimescale),
    Math.round(edit.mediaTime * mediaTimescale),
  ]);
  const wide = entries.some(([d, m]) => d > 0xffffffff || m > 0x7fffffff);
  const entrySize = wide ? 20 : 12;
  const body = new Uint8Array(8 + entries.length * entrySize);
  body[0] = wide ? 1 : 0;
  setU32(body, 4, entries.length);
  entries.forEach(([duration, mediaTime], index) => {
    const at = 8 + index * entrySize;
    if (wide) {
      setU64(body, at, duration);
      if (mediaTime < 0) {
        setU32(body, at + 8, 0xffffffff);
        setU32(body, at + 12, 0xffffffff);
      } else setU64(body, at + 8, mediaTime);
      setU32(body, at + 16, 0x00010000);
    } else {
      setU32(body, at, duration);
      setU32(body, at + 4, mediaTime < 0 ? 0xffffffff : mediaTime);
      setU32(body, at + 8, 0x00010000);
    }
  });
  return box('edts', box('elst', body));
}

/** Edits to add, by kind of track. */
export type TrackEdits = { video?: EditTiming; audio?: EditTiming };

function fullBoxTimescale(bytes: Uint8Array, ref: BoxRef): number {
  const version = bytes[ref.start + ref.header] ?? 0;
  return u32(bytes, ref.start + ref.header + (version === 1 ? 20 : 12));
}

/**
 * Rewrites a `moov`: chunk offsets moved by `offsetDelta`, an edit list on each track named in
 * `edits` (replacing any it had), and track and movie durations set to what the edits show.
 * Returns null when an offset would no longer fit (the caller then leaves the layout alone).
 */
export function patchMoov(
  source: Uint8Array,
  edits: TrackEdits,
  offsetDelta: number,
): Uint8Array | null {
  const moov = source.slice();
  const [root] = listBoxes(moov, 0, moov.length);
  if (!root || root.type !== 'moov') return null;
  const top = listBoxes(moov, root.header, root.size);
  const mvhd = top.find((b) => b.type === 'mvhd');
  if (!mvhd) return null;
  const movieTimescale = fullBoxTimescale(moov, mvhd);
  let movieDuration = 0;
  const rebuilt: Uint8Array[] = [];
  for (const ref of top) {
    if (ref.type !== 'trak') {
      rebuilt.push(moov.subarray(ref.start, ref.start + ref.size));
      continue;
    }
    const mdia = child(moov, ref, 'mdia');
    const hdlr = mdia && child(moov, mdia, 'hdlr');
    const mdhd = mdia && child(moov, mdia, 'mdhd');
    const minf = mdia && child(moov, mdia, 'minf');
    const stbl = minf && child(moov, minf, 'stbl');
    if (stbl && offsetDelta !== 0) {
      for (const table of listBoxes(moov, stbl.start + stbl.header, stbl.start + stbl.size)) {
        if (table.type !== 'stco' && table.type !== 'co64') continue;
        const body = table.start + table.header + 4;
        const count = u32(moov, body);
        for (let i = 0; i < count; i += 1) {
          if (table.type === 'stco') {
            const at = body + 4 + i * 4;
            if (at + 4 > table.start + table.size) break;
            const value = u32(moov, at) + offsetDelta;
            if (value > 0xffffffff) return null;
            setU32(moov, at, value);
          } else {
            const at = body + 4 + i * 8;
            if (at + 8 > table.start + table.size) break;
            setU64(moov, at, u64(moov, at) + offsetDelta);
          }
        }
      }
    }
    const handler = hdlr ? typeAt(moov, hdlr.start + hdlr.header + 8) : '';
    const edit = handler === 'vide' ? edits.video : handler === 'soun' ? edits.audio : undefined;
    const parts = listBoxes(moov, ref.start + ref.header, ref.start + ref.size);
    if (!edit || !mdhd) {
      rebuilt.push(moov.subarray(ref.start, ref.start + ref.size));
      continue;
    }
    const shown = edit.empty + edit.duration;
    movieDuration = Math.max(movieDuration, Math.round(shown * movieTimescale));
    const trakParts: Uint8Array[] = [];
    for (const part of parts) {
      if (part.type === 'edts') continue;
      const bytes = moov.slice(part.start, part.start + part.size);
      trakParts.push(bytes);
      if (part.type === 'tkhd') {
        const version = bytes[part.header] ?? 0;
        const value = Math.round(shown * movieTimescale);
        // After version and flags: creation, modification, track id, a reserved word, duration.
        if (version === 1) setU64(bytes, part.header + 28, value);
        else setU32(bytes, part.header + 20, Math.min(0xffffffff, value));
        trakParts.push(editBox(edit, movieTimescale, fullBoxTimescale(moov, mdhd)));
      }
    }
    rebuilt.push(box('trak', ...trakParts));
  }
  const out = box('moov', ...rebuilt);
  if (movieDuration > 0) {
    const [newRoot] = listBoxes(out, 0, out.length);
    const newMvhd = newRoot && listBoxes(out, 8, newRoot.size).find((b) => b.type === 'mvhd');
    if (newMvhd) {
      const version = out[newMvhd.start + newMvhd.header] ?? 0;
      const at = newMvhd.start + newMvhd.header + (version === 1 ? 24 : 16);
      if (version === 1) setU64(out, at, movieDuration);
      else setU32(out, at, Math.min(0xffffffff, movieDuration));
    }
  }
  return out;
}

/**
 * Turns what mp4-muxer wrote (ftyp, mdat, then moov, with `fastStart: false`) into the parts of
 * the finished file: ftyp, the patched moov, then the media. If the layout is not that, the moov
 * is patched where it stands.
 */
export function finishMp4(writer: PieceWriter, edits: TrackEdits): Uint8Array[] {
  const head = (pos: number) => writer.read(pos, 16);
  const boxes: BoxRef[] = [];
  let pos = 0;
  while (pos + 8 <= writer.length) {
    const h = head(pos);
    let size = u32(h, 0);
    let header = 8;
    if (size === 1) {
      size = u64(h, 8);
      header = 16;
    } else if (size === 0) size = writer.length - pos;
    if (size < header) break;
    boxes.push({ type: typeAt(h, 4), start: pos, size, header });
    pos += size;
  }
  const moovIndex = boxes.findIndex((b) => b.type === 'moov');
  const moovRef = boxes[moovIndex];
  if (!moovRef) return writer.slices(0, writer.length);
  const moov = writer.read(moovRef.start, moovRef.size);
  const ftyp = boxes[0]?.type === 'ftyp' ? boxes[0] : undefined;
  const movable = ftyp !== undefined && moovIndex === boxes.length - 1 && moovIndex > 1;
  if (movable) {
    const sized = patchMoov(moov, edits, 0);
    const moved = sized && patchMoov(moov, edits, sized.length);
    if (moved && ftyp) {
      return [...writer.slices(0, ftyp.size), moved, ...writer.slices(ftyp.size, moovRef.start)];
    }
  }
  const patched = patchMoov(moov, edits, 0) ?? moov;
  return [
    ...writer.slices(0, moovRef.start),
    patched,
    ...writer.slices(moovRef.start + moovRef.size, writer.length),
  ];
}
