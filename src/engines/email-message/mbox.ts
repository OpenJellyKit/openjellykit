/*
 * Splitting an mbox mailbox into messages, a chunk at a time, so that a
 * mailbox of any size is read with a few megabytes of memory.
 *
 * A message starts after a "From " separator line. A line starting "From " is
 * a separator when it opens the file or follows a blank line, which is how
 * every common writer separates messages; a line inside a message that would
 * look like one is written as ">From " (mboxo and mboxrd), and
 * `unquoteMboxMessage` takes one ">" off such lines again (the mboxrd rule).
 */

/** A message's place in the mailbox file, and the start of its header block. */
export type MboxMessageRange = {
  /** Offset of the first byte of the message, after its separator line. */
  start: number;
  /** Offset just past its last byte (the blank line before the next separator excluded). */
  end: number;
  /** The separator line, without "From " and the line break. */
  envelope: string;
  /** The message's header block, at most `MAX_HEADER_CAPTURE` bytes of it. */
  header: Uint8Array<ArrayBuffer>;
};

/** Most bytes of a message's header block kept for its summary. */
export const MAX_HEADER_CAPTURE = 64 * 1024;
/** Bytes of a line examined to tell a separator from text. */
const LINE_HEAD = 512;

const F = 0x46;
const LF = 0x0a;
const CR = 0x0d;
const GT = 0x3e;
const FROM_SPACE = [0x46, 0x72, 0x6f, 0x6d, 0x20];

function isFromSpace(head: Uint8Array, length: number, at = 0): boolean {
  if (length - at < 5) return false;
  for (let index = 0; index < 5; index += 1) {
    if (head[at + index] !== FROM_SPACE[index]) return false;
  }
  return true;
}

class ByteList {
  private parts: Uint8Array[] = [];
  length = 0;
  push(part: Uint8Array, limit: number): void {
    const room = limit - this.length;
    if (room <= 0 || part.length === 0) return;
    const taken = part.length > room ? part.subarray(0, room) : part;
    this.parts.push(taken.slice());
    this.length += taken.length;
  }
  take(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    this.parts = [];
    this.length = 0;
    return out;
  }
}

/**
 * A splitter fed the mailbox in order, a chunk at a time. `write` takes each
 * chunk; `end` returns the messages found. Chunks may cut lines anywhere.
 */
export function createMboxSplitter() {
  let ranges: MboxMessageRange[] = [];
  let found = 0;
  const decoder = new TextDecoder('latin1');
  let offset = 0;
  let lineStart = 0;
  let head = new Uint8Array(LINE_HEAD);
  let headLength = 0;
  let previousBlank = true;
  let current: { start: number; envelope: string; inHeader: boolean } | null = null;
  let header = new ByteList();
  /** Offset where the last blank line before the current position began. */
  let blankStart = -1;

  function finishMessage(at: number) {
    if (!current) return;
    // The blank line that precedes a separator belongs to the mailbox, not the message.
    const end = previousBlank && blankStart >= current.start ? blankStart : at;
    ranges.push({
      start: current.start,
      end: Math.max(current.start, end),
      envelope: current.envelope,
      header: header.take(),
    });
    found += 1;
    current = null;
  }

  function endLine(lineEnd: number) {
    const length = Math.min(headLength, LINE_HEAD);
    let content = length;
    if (content > 0 && head[content - 1] === LF) content -= 1;
    if (content > 0 && head[content - 1] === CR) content -= 1;
    const lineLength = lineEnd - lineStart;
    const blank = lineLength <= 2 && content === 0;
    if (isFromSpace(head, content) && previousBlank) {
      finishMessage(lineStart);
      current = {
        start: lineEnd,
        envelope: decoder.decode(head.subarray(5, content)).trim(),
        inHeader: true,
      };
    } else if (current?.inHeader && blank) {
      current.inHeader = false;
    }
    if (blank) blankStart = lineStart;
    previousBlank = blank;
    lineStart = lineEnd;
    headLength = 0;
  }

  return {
    /** Feeds the next chunk of the file. */
    write(chunk: Uint8Array): void {
      let at = 0;
      while (at < chunk.length) {
        const newline = chunk.indexOf(LF, at);
        const stop = newline < 0 ? chunk.length : newline + 1;
        if (headLength < LINE_HEAD) {
          const piece = chunk.subarray(at, Math.min(stop, at + LINE_HEAD - headLength));
          head.set(piece, headLength);
        }
        headLength += stop - at;
        // A separator always follows a blank line, which closed the header block
        // before it, so only the lines of the current message's header are kept.
        if (current?.inHeader) header.push(chunk.subarray(at, stop), MAX_HEADER_CAPTURE);
        at = stop;
        if (newline >= 0) endLine(offset + stop);
      }
      offset += chunk.length;
    },
    /**
     * Returns the messages finished since the last call and forgets them, so
     * a caller that summarises as it goes holds no header it is done with.
     */
    take(): MboxMessageRange[] {
      const done = ranges;
      ranges = [];
      return done;
    },
    /** Closes the last message and returns every message found and not yet taken, in order. */
    end(): MboxMessageRange[] {
      if (headLength > 0) endLine(offset);
      finishMessage(offset);
      head = new Uint8Array(0);
      header = new ByteList();
      return ranges;
    },
    /** Messages found so far, taken or not. */
    get count(): number {
      return found;
    },
  };
}

/** Whether a line (without its break) is ">From ", ">>From "… */
function isQuotedFrom(bytes: Uint8Array, at: number, end: number): boolean {
  let index = at;
  while (index < end && bytes[index] === GT) index += 1;
  return index > at && end - index >= 5 && bytes[index] === F && isFromSpace(bytes, end, index);
}

/**
 * A message's bytes as they were before they went into the mailbox: one ">"
 * is removed from every line that starts with ">From ", ">>From "…
 */
export function unquoteMboxMessage(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(bytes.length);
  let written = 0;
  let at = 0;
  while (at < bytes.length) {
    const newline = bytes.indexOf(LF, at);
    const stop = newline < 0 ? bytes.length : newline + 1;
    const from = isQuotedFrom(bytes, at, stop) ? at + 1 : at;
    out.set(bytes.subarray(from, stop), written);
    written += stop - from;
    at = stop;
  }
  return out.slice(0, written);
}
