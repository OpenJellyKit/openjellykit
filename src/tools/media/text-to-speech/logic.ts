/** One piece of the text, spoken as one utterance: its place in the text and its words. */
export type Segment = { start: number; end: number; text: string };

/**
 * The longest piece spoken at once. Some engines stop or stall partway through
 * a long utterance, and a short one also makes the highlight follow closely.
 */
export const MAX_SEGMENT = 220;

type SentenceSegmenter = (text: string) => Iterable<{ index: number; segment: string }>;

/** The platform's sentence splitter, when it has one (every current browser does). */
export function platformSegmenter(locale?: string): SentenceSegmenter | undefined {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return undefined;
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  return (text) => segmenter.segment(text);
}

const TERMINATORS = new Set(['.', '!', '?', '…', '。', '！', '？', '؟', '।']);
const CLOSERS = new Set(['"', "'", '”', '’', ')', ']', '»', '」', '』']);
/** Full-width marks end a sentence with no space after them. */
const SPACELESS = new Set(['。', '！', '？']);

/** A plain splitter for engines without Intl.Segmenter: ends after . ! ? and their kin. */
export function fallbackSegmenter(text: string): { index: number; segment: string }[] {
  const pieces: { index: number; segment: string }[] = [];
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? '';
    const breaksLine = char === '\n' && text[index + 1] === '\n';
    if (TERMINATORS.has(char) || breaksLine) {
      let end = index + 1;
      while (
        end < text.length &&
        (TERMINATORS.has(text[end] ?? '') || CLOSERS.has(text[end] ?? ''))
      ) {
        end += 1;
      }
      const next = text[end];
      if (next === undefined || /\s/.test(next) || SPACELESS.has(char) || breaksLine) {
        while (end < text.length && /\s/.test(text[end] ?? '')) end += 1;
        pieces.push({ index: start, segment: text.slice(start, end) });
        start = end;
        index = end;
        continue;
      }
    }
    index += 1;
  }
  if (start < text.length) pieces.push({ index: start, segment: text.slice(start) });
  return pieces;
}

/**
 * Splits text into the pieces to speak, in order: sentences, with any longer
 * than `MAX_SEGMENT` cut at the last comma, semicolon, colon or space that
 * fits (or, failing that, at a character boundary). Blank pieces are left out.
 * Positions are UTF-16 offsets into the original text, for highlighting.
 */
export function splitSentences(
  text: string,
  segmenter: SentenceSegmenter = platformSegmenter() ?? fallbackSegmenter,
): Segment[] {
  const segments: Segment[] = [];
  for (const { index, segment } of segmenter(text)) {
    let offset = 0;
    while (offset < segment.length) {
      const rest = segment.slice(offset);
      const length = rest.length <= MAX_SEGMENT ? rest.length : cutPoint(rest);
      pushTrimmed(segments, segment.slice(offset, offset + length), index + offset);
      offset += length;
    }
  }
  return segments;
}

function cutPoint(text: string): number {
  const window = text.slice(0, MAX_SEGMENT);
  for (const marks of [/[,;:،、，；：](?=\s|$)/g, /\s/g]) {
    let last = -1;
    for (const match of window.matchAll(marks)) last = match.index + match[0].length;
    if (last > MAX_SEGMENT / 3) return last;
  }
  // No break at all: cut, but never between the two halves of a surrogate pair.
  const code = text.charCodeAt(MAX_SEGMENT - 1);
  return code >= 0xd800 && code <= 0xdbff ? MAX_SEGMENT - 1 : MAX_SEGMENT;
}

function pushTrimmed(segments: Segment[], piece: string, at: number) {
  const leading = piece.length - piece.trimStart().length;
  const trimmed = piece.trim();
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(trimmed)) return;
  segments.push({ start: at + leading, end: at + leading + trimmed.length, text: trimmed });
}

/** What the tool needs to know of a system voice. */
export type VoiceInfo = {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
};

const primary = (lang: string) => lang.toLowerCase().split(/[-_]/)[0] ?? '';

/**
 * The voices to offer: on-device voices only unless `allowOnline`, those in
 * the reader's language first (the exact region before others), then the rest
 * by language and name.
 */
export function orderVoices(
  voices: readonly VoiceInfo[],
  preferredLang: string,
  allowOnline: boolean,
): VoiceInfo[] {
  const wanted = preferredLang.toLowerCase().replace('_', '-');
  const rank = (voice: VoiceInfo) => {
    const lang = voice.lang.toLowerCase().replace('_', '-');
    if (lang === wanted) return 0;
    if (primary(lang) === primary(wanted)) return 1;
    return 2;
  };
  return voices
    .filter((voice) => allowOnline || voice.localService)
    .slice()
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.lang.localeCompare(b.lang) ||
        Number(b.default) - Number(a.default) ||
        a.name.localeCompare(b.name),
    );
}

/** The voice to use: the one asked for if offered, else the system default if offered, else the first. */
export function pickVoice(voices: readonly VoiceInfo[], wanted: string): VoiceInfo | undefined {
  return (
    voices.find((voice) => voice.voiceURI === wanted) ??
    voices.find((voice) => voice.default) ??
    voices[0]
  );
}
