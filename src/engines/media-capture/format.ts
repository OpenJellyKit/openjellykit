/**
 * Which container a recording is made in, and what its file is called.
 *
 * Browsers differ: Chromium and Firefox record WebM (Opus audio, VP8 or VP9
 * video), Safari has long recorded MP4 (AAC, H.264) and newer versions also
 * WebM. The format is chosen by asking the browser, in a fixed order, and the
 * file's extension is decided afterwards from the bytes that were recorded,
 * so a file is never named for a container it is not in.
 */
import { code } from '@/lib/strings';

export type RecordingKind = 'audio' | 'video';
export type Container = 'webm' | 'mp4' | 'ogg' | 'matroska';

export type RecordingFormat = {
  /** The type to hand to MediaRecorder. */
  mimeType: string;
  container: Container;
};

/** Preference order. WebM first: it is what Chromium and Firefox record best. */
export const AUDIO_CANDIDATES: readonly string[] = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

export const VIDEO_CANDIDATES: readonly string[] = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

/**
 * For video without a sound track. Naming an audio codec for a stream with
 * no audio makes Firefox's recorder never finish, so these name none.
 */
export const SILENT_VIDEO_CANDIDATES: readonly string[] = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

/**
 * The first candidate the browser says it can record, or null when it
 * accepts none (the recorder then lets the browser choose, and the bytes
 * decide the name). A throwing `isTypeSupported` counts as "no". Pass
 * `{ audio: false }` for video that has no sound track.
 */
export function pickRecordingFormat(
  kind: RecordingKind,
  isTypeSupported: (type: string) => boolean,
  { audio = true }: { audio?: boolean } = {},
): RecordingFormat | null {
  const candidates =
    kind === 'audio' ? AUDIO_CANDIDATES : audio ? VIDEO_CANDIDATES : SILENT_VIDEO_CANDIDATES;
  for (const mimeType of candidates) {
    let supported = false;
    try {
      supported = isTypeSupported(mimeType);
    } catch {
      supported = false;
    }
    const container = containerOf(mimeType);
    if (supported && container) return { mimeType, container };
  }
  return null;
}

/** The browser's own answer, or "nothing" where there is no MediaRecorder. */
export function browserTypeSupport(): (type: string) => boolean {
  const Recorder = (globalThis as { MediaRecorder?: { isTypeSupported?: (t: string) => boolean } })
    .MediaRecorder;
  if (typeof Recorder?.isTypeSupported !== 'function') return () => false;
  return (type) => Recorder.isTypeSupported?.(type) === true;
}

/** The container a MIME type names, ignoring parameters and case. */
export function containerOf(mimeType: string): Container | null {
  const essence = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  const subtype = essence.split('/')[1] ?? '';
  if (subtype === 'webm') return 'webm';
  if (subtype === 'mp4' || subtype === 'x-m4a' || subtype === 'm4a') return 'mp4';
  if (subtype === 'ogg') return 'ogg';
  if (subtype === 'x-matroska' || subtype === 'matroska') return 'matroska';
  return null;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  for (let i = start; i < start + length && i < bytes.length; i += 1) {
    text += String.fromCharCode(bytes[i] ?? 0);
  }
  return text;
}

/** How many leading bytes sniffContainer needs to see. */
export const SNIFF_BYTES = 64;

/**
 * The container the first bytes of a file are in, or null when they match
 * none this engine knows. EBML files are WebM unless their DocType says
 * Matroska.
 */
export function sniffContainer(bytes: Uint8Array): Container | null {
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return ascii(bytes, 0, SNIFF_BYTES).includes('matroska') ? 'matroska' : 'webm';
  }
  if (ascii(bytes, 0, 4) === 'OggS') return 'ogg';
  const box = ascii(bytes, 4, 4);
  if (box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'free') return 'mp4';
  return null;
}

/** The file extension for a container, without the dot. Unknown is "bin": never a guess. */
export function extensionFor(container: Container | null, kind: RecordingKind): string {
  switch (container) {
    case 'webm':
      return code`webm`;
    case 'mp4':
      return kind === 'audio' ? code`m4a` : code`mp4`;
    case 'ogg':
      return kind === 'audio' ? code`ogg` : code`ogv`;
    case 'matroska':
      return kind === 'audio' ? code`mka` : code`mkv`;
    default:
      return code`bin`;
  }
}

/** The plain MIME type for a saved file in a container. */
export function blobTypeFor(container: Container | null, kind: RecordingKind): string {
  switch (container) {
    case 'webm':
      return `${kind}/webm`;
    case 'mp4':
      return `${kind}/mp4`;
    case 'ogg':
      return `${kind}/ogg`;
    case 'matroska':
      return `${kind}/x-matroska`;
    default:
      return 'application/octet-stream';
  }
}

/**
 * What a finished recording really is: the bytes decide, the type the
 * recorder reported is the fallback, and an unknown container stays unknown.
 */
export function settleFormat(
  head: Uint8Array,
  reportedType: string,
  kind: RecordingKind,
): { container: Container | null; extension: string; mimeType: string } {
  const container = sniffContainer(head) ?? containerOf(reportedType);
  const mimeType =
    container && containerOf(reportedType) === container && reportedType
      ? reportedType
      : blobTypeFor(container, kind);
  return { container, extension: extensionFor(container, kind), mimeType };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** "voice-2026-12-05-143022.webm", in local time. */
export function captureFileName(stem: string, extension: string, at: Date): string {
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return code`${stem}-${date}-${time}.${extension}`;
}
