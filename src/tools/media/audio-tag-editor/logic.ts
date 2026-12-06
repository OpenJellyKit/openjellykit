import { sniffImageType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import {
  NO_OFFSET,
  chapterOffsets,
  commentValue,
  convertFrame,
  frameContent,
  parseTag,
  pictureValue,
  readEndTag,
  readId3v1,
  readStrings,
  readTagHeader,
  textFrame23,
  textFrameValue,
  writeSyncsafe,
  type DropReason,
  type EndTag,
  type Id3Version,
  type Id3v1,
  type ParsedTag,
  type RawFrame,
} from './id3';
import {
  findFirstFrame,
  isVbrHeader,
  silentMp3,
  sniffOtherFormat,
  type MpegFrame,
  type OtherFormat,
} from './mpeg';
import { s } from './strings';

export { silentMp3 };

/** Covers above this are refused: they bloat every copy of the file and strain phones. */
export const MAX_COVER_BYTES = 10 * 1024 * 1024;
/** How much of the file after the tag is searched for the first audio frame. */
const SNIFF_BYTES = 64 * 1024;
/** Room left after the frames so that a later edit can grow the tag in place. */
export const PADDING = 2048;
const MAX_TAG_BODY = 0x0fffffff;
/** How many further ID3v2 tags after the first are stepped over. */
const MAX_EXTRA_TAGS = 16;

export type TagFields = {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  year: string;
  track: string;
  disc: string;
  genre: string;
  composer: string;
  comment: string;
};

export const FIELD_NAMES = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'composer',
  'genre',
  'year',
  'track',
  'disc',
  'comment',
] as const satisfies readonly (keyof TagFields)[];

export type Cover = {
  data: Uint8Array;
  mime: string;
  /** APIC picture type: 3 is the front cover. */
  type: number;
  description: string;
};

/** A frame that is carried over, or not, described for the person. */
export type FrameNote = { id: string; detail?: string; reason?: LostReason };

export type LostReason =
  | { kind: DropReason }
  | { kind: 'full-date'; date: string }
  | { kind: 'damaged'; bytes: number }
  | { kind: 'too-many' }
  | { kind: 'offset-in-tag' }
  | { kind: 'offset-unchecked' }
  | { kind: 'offset-past-end' };

export type OpenedMp3 = {
  name: string;
  size: number;
  fields: TagFields;
  cover: Cover | null;
  /** The ID3v2 version found, or null. */
  version: Id3Version | null;
  hasV1: boolean;
  /** Further ID3v2 tags right after the first, kept unread in the new file. */
  extraTags: number;
  /** An APE tag or Lyrics3 block just before the end (or the ID3v1 tag), kept as it is. */
  endTag: EndTag | null;
  stream: MpegFrame;
  /** The stream starts with a variable-bit-rate header frame. */
  vbr: boolean;
  /** Frames the form does not show, already in ID3v2.3 form. */
  carried: Uint8Array[];
  /**
   * Chapter byte offsets in the carried frames (part index, byte index) that
   * count from the start of the file, so move with the audio when the tag's
   * size changes.
   */
  chapterOffsets: { part: number; at: number }[];
  kept: FrameNote[];
  lost: FrameNote[];
  /** Frames kept under ID3v2.4 ids that ID3v2.3 does not define, so a reader may skip them. */
  renamed: FrameNote[];
  /** Frames that are kept, but not exactly as they were, and why. */
  changed: FrameNote[];
  /** Where the audio starts and ends in the original file. */
  audioStart: number;
  audioEnd: number;
  commentLanguage: string;
  commentDescription: string;
};

export const EMPTY_FIELDS: TagFields = {
  title: '',
  artist: '',
  album: '',
  albumArtist: '',
  year: '',
  track: '',
  disc: '',
  genre: '',
  composer: '',
  comment: '',
};

/** Frame ids the form edits, per field, in ID3v2.2 / 2.3 / 2.4. */
const FORM_TEXT: Record<Exclude<keyof TagFields, 'comment'>, string[]> = {
  title: ['TT2', 'TIT2'],
  artist: ['TP1', 'TPE1'],
  album: ['TAL', 'TALB'],
  albumArtist: ['TP2', 'TPE2'],
  year: ['TYE', 'TYER', 'TDRC'],
  track: ['TRK', 'TRCK'],
  disc: ['TPA', 'TPOS'],
  genre: ['TCO', 'TCON'],
  composer: ['TCM', 'TCOM'],
};

/**
 * ID3v2.4 frames with no equivalent in ID3v2.3, kept as they are under their
 * own ids. TIPL, TMCL and TDOR do have one (IPLS, TORY) and are converted;
 * SEEK, ASPI and SIGN are not kept at all; TDRC is the form's year.
 */
const V24_ONLY = new Set([
  'TDEN',
  'TDRL',
  'TDTG',
  'TMOO',
  'TPRO',
  'TSOA',
  'TSOP',
  'TSOT',
  'TSST',
  'RVA2',
  'EQU2',
  'TIPL',
  'TMCL',
  'TDOR',
]);
const CREDITS = new Set(['TIPL', 'TMCL', 'IPLS']);

const GENRE_REFERENCE = /^\s*\((\d+)\)|^\s*(\d+)\s*$/;

function formatName(format: OtherFormat): string {
  switch (format) {
    case 'flac':
      return s.formatFlac;
    case 'wav':
      return s.formatWav;
    case 'ogg':
      return s.formatOgg;
    case 'mp4':
      return s.formatMp4;
    case 'aiff':
      return s.formatAiff;
    case 'matroska':
      return s.formatMatroska;
    case 'wma':
      return s.formatWma;
    case 'aac':
      return s.formatAac;
    case 'midi':
      return s.formatMidi;
    case 'amr':
      return s.formatAmr;
  }
}

async function bytesOf(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

/** Strips characters a tag cannot hold (the terminator) and surrounding space. */
export function clean(value: string): string {
  return value.replace(/\u0000/g, '').trim();
}

function isImage(data: Uint8Array): 'image/jpeg' | 'image/png' | null {
  const format = sniffImageType(data)?.format;
  return format === 'jpeg' ? 'image/jpeg' : format === 'png' ? 'image/png' : null;
}

/** Image kinds the tag writer can label; anything else is carried over as stored. */
function writableImage(data: Uint8Array): boolean {
  const format = sniffImageType(data)?.format;
  return format === 'jpeg' || format === 'png' || format === 'gif' || format === 'webp';
}

/** Refuses a picture by its size alone, before it is read. */
export function checkCoverSize(bytes: number): void {
  if (bytes === 0) throw new ToolError(s.coverEmpty);
  if (bytes > MAX_COVER_BYTES) throw new ToolError(s.coverTooLarge(bytes));
}

/** Checks a picture chosen as the new cover. */
export function readCover(data: Uint8Array): Cover {
  checkCoverSize(data.length);
  const mime = isImage(data);
  if (!mime) throw new ToolError(s.coverNotImage);
  return { data, mime, type: 3, description: '' };
}

/** The value of a form field from the tag, or '' when it is not there or cannot be read. */
function textOf(tag: ParsedTag, ids: string[]): { value: string; frame: RawFrame | null } {
  const frame = tag.frames.find((f) => ids.includes(f.id)) ?? null;
  if (!frame) return { value: '', frame: null };
  const content = frameContent(frame, tag.version);
  if (!content) return { value: '', frame: null };
  return { value: clean(textFrameValue(content)), frame };
}

/** Picks the comment the form shows: the first without a description, else the first readable one. */
function mainComment(
  tag: ParsedTag,
): { frame: RawFrame; language: string; description: string; text: string } | null {
  const ids = tag.version === 2 ? ['COM'] : ['COMM'];
  let fallback: { frame: RawFrame; language: string; description: string; text: string } | null =
    null;
  for (const frame of tag.frames) {
    if (!ids.includes(frame.id)) continue;
    const content = frameContent(frame, tag.version);
    const value = content ? commentValue(content) : null;
    if (!value) continue;
    // Player bookkeeping such as loudness data lives in described comments.
    if (value.description === '') return { frame, ...value };
    if (!fallback && !/^itun/i.test(value.description)) fallback = { frame, ...value };
  }
  return fallback;
}

/** Picks the cover the form shows: the front cover, else the first picture. */
function mainPicture(tag: ParsedTag): { frame: RawFrame; cover: Cover } | null {
  const ids = tag.version === 2 ? ['PIC'] : ['APIC'];
  const pictures: { frame: RawFrame; cover: Cover }[] = [];
  for (const frame of tag.frames) {
    if (!ids.includes(frame.id)) continue;
    const content = frameContent(frame, tag.version);
    if (!content) continue;
    const picture = pictureValue({ ...frame, data: content }, tag.version);
    if (!picture || picture.data.length === 0 || !writableImage(picture.data)) continue;
    pictures.push({
      frame,
      cover: {
        data: picture.data,
        mime: isImage(picture.data) ?? picture.mime,
        type: picture.type,
        description: clean(picture.description),
      },
    });
  }
  return pictures.find((p) => p.cover.type === 3) ?? pictures[0] ?? null;
}

/** Genre numbers ("(17)", "17") and ID3v1 genre bytes are names in a fixed list. */
async function genreNames(file: Blob): Promise<string> {
  try {
    const { parseBlob } = await import('music-metadata');
    const metadata = await parseBlob(file, { skipCovers: true, duration: false });
    return clean((metadata.common.genres ?? []).join('/'));
  } catch {
    return '';
  }
}

/**
 * Reads what the tag editor needs from an MP3: the tag values, the cover, the
 * frames it will carry over or lose, and where the audio lies. Reads only the
 * tag, the first 64 KB after it and the last 128 bytes.
 */
export async function openMp3(file: Blob, name: string): Promise<OpenedMp3> {
  const size = file.size;
  if (size === 0) throw new ToolError(s.emptyFile);
  const head = await bytesOf(file, 0, Math.min(size, 10));
  const header = readTagHeader(head);
  let tag: ParsedTag | null = null;
  let audioStart = 0;
  if (header) {
    if (header.version < 2 || header.version > 4) throw new ToolError(s.tagVersion(header.version));
    if (!header.sizeValid) throw new ToolError(s.tagDamaged);
    if (header.totalSize > size) throw new ToolError(s.tagTruncated(header.totalSize, size));
    tag = parseTag(await bytesOf(file, 0, header.totalSize), header);
    audioStart = header.totalSize;
  }

  const tail = size - audioStart >= 128 ? await bytesOf(file, size - 128, size) : new Uint8Array();
  const v1 = readId3v1(tail);
  const audioEnd = v1 ? size - 128 : size;

  const endTag =
    audioEnd - audioStart >= 32 ? readEndTag(await bytesOf(file, audioEnd - 32, audioEnd)) : null;

  // Some taggers put a new tag in front of an old one instead of replacing it.
  // Later tags are kept as they are, but stepped over to find the audio.
  let audioFrom = audioStart;
  let extraTags = 0;
  while (extraTags < MAX_EXTRA_TAGS) {
    const next = readTagHeader(await bytesOf(file, audioFrom, Math.min(audioEnd, audioFrom + 10)));
    if (!next?.sizeValid || audioFrom + next.totalSize > audioEnd) break;
    audioFrom += next.totalSize;
    extraTags++;
  }

  const sniffEnd = Math.min(audioEnd, audioFrom + SNIFF_BYTES);
  const sniff = await bytesOf(file, audioFrom, sniffEnd);
  const other = sniffOtherFormat(sniff);
  if (other) throw new ToolError(s.notMp3Named(formatName(other)));
  const first = findFirstFrame(sniff, sniffEnd === audioEnd);
  if (!first) throw new ToolError(s.notMp3);
  if (first.frame.layer !== 3) throw new ToolError(s.notMp3Named(s.formatMp2));

  const fields = { ...EMPTY_FIELDS };
  const formFrames = new Set<RawFrame>();
  const lost: FrameNote[] = [];
  let cover: Cover | null = null;
  let commentLanguage = 'eng';
  let commentDescription = '';

  if (tag) {
    for (const [key, ids] of Object.entries(FORM_TEXT) as [keyof typeof FORM_TEXT, string[]][]) {
      const { value, frame } = textOf(tag, ids);
      fields[key] = value;
      // Every frame of a form id is replaced by the form's value; one that could
      // not be read for the form is named, since its value is lost with it.
      for (const f of tag.frames) {
        if (!ids.includes(f.id)) continue;
        formFrames.add(f);
        if (!frameContent(f, tag.version)) lost.push({ id: f.id, reason: { kind: 'compressed' } });
      }
      if (key === 'year' && frame?.id === 'TDRC') {
        fields.year = value.slice(0, 4);
        if (value.length > 4) lost.push({ id: 'TDRC', reason: { kind: 'full-date', date: value } });
      }
    }
    const comment = mainComment(tag);
    if (comment) {
      fields.comment = clean(comment.text);
      if (/^[a-z]{3}$/i.test(comment.language)) commentLanguage = comment.language;
      commentDescription = clean(comment.description);
      formFrames.add(comment.frame);
    }
    const picture = mainPicture(tag);
    if (picture) {
      cover = picture.cover;
      formFrames.add(picture.frame);
    }
  }

  if (v1) fillFromV1(fields, v1);
  const genreLookup =
    GENRE_REFERENCE.test(fields.genre) || (fields.genre === '' && v1 !== null && v1.genre < 255);
  if (genreLookup) {
    const named = await genreNames(file);
    if (named) fields.genre = named;
  }

  const carried: Uint8Array[] = [];
  const offsets: OpenedMp3['chapterOffsets'] = [];
  const kept: FrameNote[] = [];
  const renamed: FrameNote[] = [];
  const changed: FrameNote[] = [];
  if (tag) {
    // ID3v2.3 has one list of involved people (IPLS) where ID3v2.4 has two
    // (TIPL, TMCL): all of them go into a single IPLS, in the order TIPL, TMCL, IPLS.
    const others = tag.frames.filter((frame) => !formFrames.has(frame));
    const credits: { id: string; values: string[] }[] = [];
    const hasV24Credits = others.some((frame) => frame.id === 'TIPL' || frame.id === 'TMCL');
    const hasTory = others.some((frame) => frame.id === 'TORY');
    for (const frame of others) {
      const note = describeFrame(frame, tag.version);
      const converted = convertFrame(frame, tag.version);
      const content = 'bytes' in converted ? frameContent(frame, tag.version) : null;
      if (content && content.length > 0 && hasV24Credits && CREDITS.has(frame.id)) {
        const values = readStrings(content.subarray(1), content[0] ?? 0);
        if (values.length % 2 === 1) values.push('');
        credits.push({ id: frame.id, values });
        continue;
      }
      if (content && frame.id === 'TDOR' && !hasTory) {
        const date = clean(textFrameValue(content));
        const year = /^\d{4}/.exec(date)?.[0];
        if (year) {
          carried.push(textFrame23('TORY', [year], 0));
          kept.push({ id: 'TORY', detail: s.convertedFrom(['TDOR']) });
          if (date.length > 4) lost.push({ id: 'TDOR', reason: { kind: 'full-date', date } });
          continue;
        }
      }
      if ('bytes' in converted && V24_ONLY.has(frame.id)) renamed.push(note);
      if ('bytes' in converted) {
        carried.push(converted.bytes);
        kept.push(note);
        for (const inner of converted.inside ?? []) {
          const detail =
            inner.within === 'CHAP' ? s.inChapter(inner.element) : s.inContents(inner.element);
          lost.push({ id: inner.id, detail, reason: { kind: inner.reason } });
        }
      } else {
        lost.push({ ...note, reason: { kind: converted.dropped } });
      }
    }
    if (credits.length > 0) {
      const order = ['TIPL', 'TMCL', 'IPLS'];
      credits.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      carried.push(
        textFrame23(
          'IPLS',
          credits.flatMap((c) => c.values),
          1,
        ),
      );
      const from = [...new Set(credits.map((c) => c.id))].filter((id) => id !== 'IPLS');
      kept.push({ id: 'IPLS', detail: s.convertedFrom(from) });
    }
    for (const [part, bytes] of carried.entries()) {
      if (bytes[0] !== 0x43 || bytes[1] !== 0x48 || bytes[2] !== 0x41 || bytes[3] !== 0x50)
        continue;
      const found = chapterOffsets(bytes);
      if (!found) {
        // A compressed or encrypted chapter may hold offsets that can no longer be moved; one
        // too short to hold them has nothing to move and is carried exactly as it was.
        if ((bytes[9] ?? 0) & 0xc0)
          changed.push({ id: 'CHAP', reason: { kind: 'offset-unchecked' } });
        continue;
      }
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      let cleared = false;
      let pastEnd = false;
      for (const at of [found.at, found.at + 4]) {
        const offset = view.getUint32(at);
        if (offset === NO_OFFSET) continue;
        if (offset >= audioStart) {
          offsets.push({ part, at });
          // At the end of the audio means "to the end"; past it, there is nothing in the new file.
          if (offset > audioEnd) pastEnd = true;
        } else {
          // It pointed into the tag being replaced: nothing there to point at any more.
          view.setUint32(at, NO_OFFSET);
          cleared = true;
        }
      }
      if (cleared)
        changed.push({ id: 'CHAP', detail: found.element, reason: { kind: 'offset-in-tag' } });
      if (pastEnd)
        changed.push({ id: 'CHAP', detail: found.element, reason: { kind: 'offset-past-end' } });
    }
    if (tag.unreadable > 0)
      lost.push({ id: '', reason: { kind: 'damaged', bytes: tag.unreadable } });
    if (tag.truncated) lost.push({ id: '', reason: { kind: 'too-many' } });
  }

  return {
    name,
    size,
    fields,
    cover,
    version: tag?.version ?? null,
    hasV1: v1 !== null,
    extraTags,
    endTag,
    stream: first.frame,
    vbr: isVbrHeader(sniff, first.offset, first.frame),
    carried,
    chapterOffsets: offsets,
    kept,
    lost,
    renamed,
    changed,
    audioStart,
    audioEnd,
    commentLanguage,
    commentDescription,
  };
}

function fillFromV1(fields: TagFields, v1: Id3v1): void {
  if (!fields.title) fields.title = v1.title;
  if (!fields.artist) fields.artist = v1.artist;
  if (!fields.album) fields.album = v1.album;
  if (!fields.year && /^\d{4}$/.test(v1.year)) fields.year = v1.year;
  if (!fields.comment) fields.comment = v1.comment;
  if (!fields.track) fields.track = v1.track;
}

/** A short description of a frame for the kept and lost lists. */
function describeFrame(frame: RawFrame, version: Id3Version): FrameNote {
  if (version === 2) return { id: frame.id };
  if (frame.id === 'TXXX' || frame.id === 'WXXX' || frame.id === 'PRIV') {
    const content = frameContent(frame, version);
    if (content && content.length > 1) {
      const owner =
        frame.id === 'PRIV'
          ? clean(
              new TextDecoder('windows-1252').decode(
                content.subarray(0, Math.max(0, content.indexOf(0))),
              ),
            )
          : clean(textFrameValue(content).split('/')[0] ?? '');
      if (owner) return { id: frame.id, detail: owner.slice(0, 60) };
    }
  }
  return { id: frame.id };
}

const YEAR = /^\d{4}$/;
const POSITION = /^\d{1,4}(\/\d{1,4})?$/;

/** The form values made ready to write, or a ToolError naming the field to fix. */
export function checkFields(fields: TagFields): TagFields {
  const out = { ...EMPTY_FIELDS };
  for (const key of FIELD_NAMES) out[key] = clean(fields[key]);
  if (out.year && !YEAR.test(out.year)) throw new ToolError(s.badYear(out.year));
  if (out.track && !POSITION.test(out.track)) throw new ToolError(s.badTrack(out.track));
  if (out.disc && !POSITION.test(out.disc)) throw new ToolError(s.badDisc(out.disc));
  return out;
}

/**
 * The new ID3v2.3 tag: the form's frames written by the tag library, then the
 * carried frames, then padding.
 */
export async function buildTag(
  opened: Pick<OpenedMp3, 'carried' | 'commentLanguage' | 'commentDescription'> &
    Partial<Pick<OpenedMp3, 'audioStart' | 'audioEnd' | 'chapterOffsets'>>,
  input: TagFields,
  cover: Cover | null,
): Promise<Uint8Array<ArrayBuffer>> {
  const fields = checkFields(input);
  const { ID3Writer } = await import('browser-id3-writer');
  const writer = new ID3Writer(new ArrayBuffer(0));
  // Documented by the library, missing from its types: no padding, ours comes after the carried frames.
  Object.assign(writer, { padding: 0 });
  if (fields.title) writer.setFrame('TIT2', fields.title);
  if (fields.artist) writer.setFrame('TPE1', [fields.artist]);
  if (fields.album) writer.setFrame('TALB', fields.album);
  if (fields.albumArtist) writer.setFrame('TPE2', fields.albumArtist);
  if (fields.composer) writer.setFrame('TCOM', [fields.composer]);
  if (fields.genre) writer.setFrame('TCON', [fields.genre]);
  if (fields.year) writer.setFrame('TYER', Number(fields.year));
  if (fields.track) writer.setFrame('TRCK', fields.track);
  if (fields.disc) writer.setFrame('TPOS', fields.disc);
  if (fields.comment) {
    writer.setFrame('COMM', {
      language: opened.commentLanguage,
      description: opened.commentDescription,
      text: fields.comment,
    });
  }
  if (cover) {
    writer.setFrame('APIC', {
      type: cover.type,
      data: cover.data.slice().buffer,
      description: cover.description,
      useUnicodeEncoding: cover.description !== '' && /[^\u0000-ÿ]/.test(cover.description),
    });
  }
  const written = new Uint8Array(writer.addTag());
  const frames = written.subarray(10);
  const carriedLength = opened.carried.reduce((sum, part) => sum + part.length, 0);
  const bodyLength = frames.length + carriedLength + PADDING;
  if (bodyLength > MAX_TAG_BODY) throw new ToolError(s.tagTooLarge);
  const tag = new Uint8Array(10 + bodyLength);
  tag.set([0x49, 0x44, 0x33, 3, 0, 0, ...writeSyncsafe(bodyLength)]);
  tag.set(frames, 10);
  let at = 10 + frames.length;
  const starts: number[] = [];
  for (const part of opened.carried) {
    starts.push(at);
    tag.set(part, at);
    at += part.length;
  }
  // Chapter offsets count from the start of the file: the audio moves by the change in tag size.
  const shift = tag.length - (opened.audioStart ?? 0);
  const view = new DataView(tag.buffer);
  for (const { part, at: field } of opened.chapterOffsets ?? []) {
    const where = (starts[part] ?? 0) + field;
    // An offset at or past the old end of the audio becomes the new end of the audio.
    const moved = Math.min(view.getUint32(where), opened.audioEnd ?? Infinity) + shift;
    view.setUint32(where, moved >= 0 && moved < NO_OFFSET ? moved : NO_OFFSET);
  }
  return tag;
}

/**
 * The new MP3: the new tag, then the original file's audio, untouched. The
 * old ID3v2 tag and any ID3v1 tag at the end are left out.
 */
export async function saveMp3(
  file: Blob,
  opened: OpenedMp3,
  fields: TagFields,
  cover: Cover | null,
): Promise<Blob> {
  const tag = await buildTag(opened, fields, cover);
  return new Blob([tag, file.slice(opened.audioStart, opened.audioEnd)], { type: 'audio/mpeg' });
}

/** True when the form or cover differ from what was read. */
export function isChanged(opened: OpenedMp3, fields: TagFields, cover: Cover | null): boolean {
  return FIELD_NAMES.some((key) => fields[key] !== opened.fields[key]) || cover !== opened.cover;
}

const FRAME_NAMES: Record<string, string> = {
  TIT2: s.title,
  TPE1: s.artist,
  TALB: s.album,
  TPE2: s.albumArtist,
  TCOM: s.composer,
  TCON: s.genre,
  TYER: s.year,
  TRCK: s.track,
  TPOS: s.disc,
  USLT: s.nameLyrics,
  SYLT: s.nameSyncedLyrics,
  POPM: s.nameRating,
  PCNT: s.namePlayCount,
  CHAP: s.nameChapter,
  CTOC: s.nameChapterList,
  PRIV: s.namePrivate,
  TXXX: s.nameCustomText,
  WXXX: s.nameCustomLink,
  UFID: s.nameFileId,
  GEOB: s.nameObject,
  APIC: s.namePicture,
  PIC: s.namePicture,
  TBPM: s.nameBpm,
  TKEY: s.nameKey,
  TCOP: s.nameCopyright,
  TPUB: s.namePublisher,
  TENC: s.nameEncodedBy,
  TSSE: s.nameEncoder,
  TLEN: s.nameLength,
  TSRC: s.nameIsrc,
  TIT1: s.nameGrouping,
  GRP1: s.nameGrouping,
  TIT3: s.nameSubtitle,
  TEXT: s.nameLyricist,
  TPE3: s.nameConductor,
  TPE4: s.nameRemixer,
  TLAN: s.nameLanguage,
  TMED: s.nameMedia,
  TSOA: s.nameSortAlbum,
  TSOP: s.nameSortArtist,
  TSOT: s.nameSortTitle,
  TSO2: s.nameSortAlbumArtist,
  TCMP: s.nameCompilation,
  RVA2: s.nameVolume,
  RVAD: s.nameVolume,
  MCDI: s.nameCdId,
  TDAT: s.nameDate,
  TIME: s.nameTime,
  TORY: s.nameOriginalYear,
  TDOR: s.nameOriginalYear,
  TDRL: s.nameReleaseDate,
  TDRC: s.nameRecordingDate,
  COMM: s.nameComment,
  COM: s.nameComment,
  TMOO: s.nameMood,
  TDEN: s.nameEncodingTime,
  TDTG: s.nameTaggingTime,
  TPRO: s.nameProductionNotice,
  TSST: s.nameSetSubtitle,
  EQU2: s.nameEqualisation,
  TIPL: s.nameCredits,
  TMCL: s.nameCredits,
  IPLS: s.nameCredits,
  SEEK: s.nameSeek,
  SIGN: s.nameSignature,
};

/** A frame as the person reads it: "Lyrics (USLT)", "Custom text (TXXX, MOOD)". */
export function frameLabel(note: FrameNote): string {
  if (!note.id) return s.unreadableRest;
  const name = FRAME_NAMES[note.id] ?? (note.id.startsWith('W') ? s.nameLink : null) ?? s.nameOther;
  return note.detail ? s.frameLineDetail(name, note.id, note.detail) : s.frameLine(name, note.id);
}

/** Why a frame will not be kept, in words. */
export function lostReason(reason: LostReason): string {
  switch (reason.kind) {
    case 'compressed':
      return s.reasonCompressed;
    case 'discard':
      return s.reasonDiscard;
    case 'old-version':
      return s.reasonOldVersion;
    case 'encoding':
      return s.reasonEncoding;
    case 'positional':
      return s.reasonPositional;
    case 'full-date':
      return s.reasonFullDate(reason.date);
    case 'damaged':
      return s.reasonDamaged(reason.bytes);
    case 'too-many':
      return s.reasonTooMany;
    case 'offset-in-tag':
      return s.reasonOffsetInTag;
    case 'offset-unchecked':
      return s.reasonOffsetUnchecked;
    case 'offset-past-end':
      return s.reasonOffsetPastEnd;
  }
}

/** One line of the "will not be kept" list. */
export function lostLine(note: FrameNote): string {
  return note.reason ? s.lostLine(frameLabel(note), lostReason(note.reason)) : frameLabel(note);
}

/**
 * What the person is told about an APE tag or Lyrics3 block at the end. An APE
 * tag is also found at the very end of a file, so removing the ID3v1 tag after
 * it changes nothing; Lyrics3 is looked for just before an ID3v1 tag, so
 * removing that tag leaves the block where readers no longer look.
 */
export function endTagNotice(opened: Pick<OpenedMp3, 'endTag' | 'hasV1'>): string | null {
  if (opened.endTag === 'ape') return s.apeKept;
  if (opened.endTag === 'lyrics3') return opened.hasV1 ? s.lyrics3Hidden : s.lyrics3Kept;
  return null;
}

/** The audio stream, described in a line. */
export function streamLine(stream: MpegFrame, vbr = false): string {
  const channels =
    stream.channelMode === 'mono'
      ? s.mono
      : stream.channelMode === 'joint'
        ? s.jointStereo
        : stream.channelMode === 'dual'
          ? s.dualChannel
          : s.stereo;
  return vbr
    ? s.streamFactsVbr(stream.version, stream.sampleRate, channels)
    : s.streamFacts(stream.version, stream.bitrate, stream.sampleRate, channels);
}

/** The tagged sample: ten seconds of silence with every field filled in. */
export async function sampleMp3(cover: Cover | null): Promise<Uint8Array<ArrayBuffer>> {
  const audio = silentMp3(383);
  const tag = await buildTag(
    { carried: [], commentLanguage: 'eng', commentDescription: '' },
    {
      title: s.sampleTitle,
      artist: s.sampleArtist,
      album: s.sampleAlbum,
      albumArtist: s.sampleArtist,
      year: s.sampleYear,
      track: s.sampleTrack,
      disc: '',
      genre: s.sampleGenre,
      composer: '',
      comment: s.sampleComment,
    },
    cover,
  );
  const out = new Uint8Array(tag.length + audio.length);
  out.set(tag);
  out.set(audio, tag.length);
  return out;
}
