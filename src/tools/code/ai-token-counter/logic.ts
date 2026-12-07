import type { Options, TokenizerProfile } from './options';
import { TOKENIZER_LABELS } from './options';
import { s } from './strings';

export type TokenKind =
  'word' | 'subword' | 'number' | 'punctuation' | 'whitespace' | 'newline' | 'cjk' | 'emoji';

export interface TokenSpan {
  index: number;
  text: string;
  kind: TokenKind;
  bytes: number;
}

export interface ProfileSummary {
  profile: TokenizerProfile;
  label: string;
  tokens: number;
  charsPerToken: number;
}

export interface ContextAnalysis {
  limit: number;
  inputTokens: number;
  outputTokens: number;
  used: number;
  remaining: number;
  percent: number;
  inputPercent: number;
  outputPercent: number;
  status: 'ok' | 'warn' | 'over';
}

export interface CostAnalysis {
  inputRate: number;
  outputRate: number;
  requests: number;
  inputCost: number;
  outputCost: number;
  perRequest: number;
  totalCost: number;
}

export interface PromptTextAnalysis {
  profile: TokenizerProfile;
  tokenCount: number;
  characters: number;
  words: number;
  lines: number;
  utf8Bytes: number;
  charsPerToken: number;
  tokensPerWord: number;
  tokens: TokenSpan[];
  truncatedTokens: number;
  profiles: ProfileSummary[];
}

export type EstimateOptions = Pick<
  Options,
  | 'contextWindow'
  | 'customContext'
  | 'expectedOutputTokens'
  | 'inputRate'
  | 'outputRate'
  | 'requests'
>;

export interface PromptAnalysis extends PromptTextAnalysis {
  context: ContextAnalysis;
  cost: CostAnalysis;
}

export const MAX_VISUAL_TOKENS = 1500;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const ALL_PROFILES: readonly TokenizerProfile[] = [
  'modern-bpe',
  'classic-bpe',
  'sentencepiece',
  'code-bpe',
];

interface ProfileConfig {
  /** Max length of a single lowercase alphabetic word before subword splitting. */
  maxSingleWordLen: number;
  /** Chunk size when splitting long words or identifiers into subwords. */
  subwordChunk: number;
  /** Max digits per numeric token (3 for modern/classic BPE, 1 for SentencePiece). */
  digitGroup: number;
  /** Whether a single leading space merges into the following word (GPT/BPE style). */
  mergeLeadingSpace: boolean;
  /** Whether runs of 2-8 spaces merge into single indentation tokens (code-aware). */
  mergeIndentRuns: boolean;
  /** Whether compound programming operators (===, =>, !==, ::, ->, etc.) stay one token. */
  mergeCodeOperators: boolean;
  /** Approx tokens per CJK ideograph/syllable (can be >1 for smaller/classic vocabs). */
  cjkExtraSplitEvery: number;
  /** Max punctuation chars merged into one token. */
  maxPunctRun: number;
}

const PROFILE_CONFIGS: Record<TokenizerProfile, ProfileConfig> = {
  'modern-bpe': {
    maxSingleWordLen: 11,
    subwordChunk: 6,
    digitGroup: 3,
    mergeLeadingSpace: true,
    mergeIndentRuns: true,
    mergeCodeOperators: true,
    cjkExtraSplitEvery: 0, // ~1 token per CJK char in ~200K multilingual BPE
    maxPunctRun: 3,
  },
  'classic-bpe': {
    maxSingleWordLen: 9,
    subwordChunk: 5,
    digitGroup: 3,
    mergeLeadingSpace: true,
    mergeIndentRuns: true,
    mergeCodeOperators: false,
    cjkExtraSplitEvery: 2, // ~1.5 tokens per CJK char in ~100K English-heavy BPE
    maxPunctRun: 2,
  },
  sentencepiece: {
    maxSingleWordLen: 8,
    subwordChunk: 4,
    digitGroup: 1, // SentencePiece splits each digit individually
    mergeLeadingSpace: true,
    mergeIndentRuns: false,
    mergeCodeOperators: false,
    cjkExtraSplitEvery: 4, // ~1.25 tokens per CJK char
    maxPunctRun: 1,
  },
  'code-bpe': {
    maxSingleWordLen: 12,
    subwordChunk: 6,
    digitGroup: 3,
    mergeLeadingSpace: true,
    mergeIndentRuns: true,
    mergeCodeOperators: true,
    cjkExtraSplitEvery: 3,
    maxPunctRun: 4,
  },
};

const CODE_OPERATORS = new Set([
  '===',
  '!==',
  '>>>',
  '<<=',
  '>>=',
  '...',
  '**=',
  '??=',
  '&&=',
  '||=',
  '=>',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '??',
  '::',
  '->',
  '<-',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**',
  '?.',
  '/*',
  '*/',
  '//',
  '</',
  '/>',
]);

const IS_OP_START = new Uint8Array(128);
for (const op of CODE_OPERATORS) {
  IS_OP_START[op.charCodeAt(0)] = 1;
}

const RE_CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const RE_LATIN_OR_LETTER = /\p{L}/u;
const RE_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;
const RE_EMOJI_OR_SYMBOL = /[\p{Extended_Pictographic}\p{Emoji_Component}]/u;

function isAsciiUpper(code: number): boolean {
  return code >= 65 && code <= 90;
}

function isAsciiLower(code: number): boolean {
  return code >= 97 && code <= 122;
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isWhitespaceCode(code: number): boolean {
  if (code <= 0x20) {
    return code === 0x20 || (code >= 0x09 && code <= 0x0d);
  }
  if (code < 0xa0) return false;
  return (
    code === 0x00a0 ||
    code === 0xfeff ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000
  );
}

function isNonCjkLetterUnit(text: string, idx: number): boolean {
  const code = text.charCodeAt(idx);
  if (code < 0x80) return isAsciiLetter(code);
  const ch = text[idx]!;
  return RE_LATIN_OR_LETTER.test(ch) && !RE_CJK_CHAR.test(ch);
}

function isLetterOrNumberAt(text: string, idx: number, len: number): boolean {
  if (idx >= len) return false;
  const code = text.charCodeAt(idx);
  if (code < 0x80) return isAsciiLetter(code) || isAsciiDigit(code);
  const cp = text.codePointAt(idx)!;
  const ch = cp > 0xffff ? text.slice(idx, idx + 2) : text[idx]!;
  return RE_LETTER_OR_NUMBER.test(ch);
}

/** Matches English contractions (`'s`, `'d`, `'m`, `'t`, `'ll`, `'ve`, `'re`, case-matched) without allocating. */
function matchContractionLength(text: string, i: number, len: number): number {
  if (i + 1 >= len) return 0;
  const c1 = text.charCodeAt(i + 1);
  // Single-letter contractions: 's, 'd, 'm, 't (upper or lower)
  if (
    c1 === 115 ||
    c1 === 100 ||
    c1 === 109 ||
    c1 === 116 ||
    c1 === 83 ||
    c1 === 68 ||
    c1 === 77 ||
    c1 === 84
  ) {
    return isLetterOrNumberAt(text, i + 2, len) ? 0 : 2;
  }
  // Two-letter contractions: 'll, 've, 're, 'LL, 'VE, 'RE
  if (i + 2 < len) {
    const c2 = text.charCodeAt(i + 2);
    if (
      (c1 === 108 && c2 === 108) ||
      (c1 === 118 && c2 === 101) ||
      (c1 === 114 && c2 === 101) ||
      (c1 === 76 && c2 === 76) ||
      (c1 === 86 && c2 === 69) ||
      (c1 === 82 && c2 === 69)
    ) {
      return isLetterOrNumberAt(text, i + 3, len) ? 0 : 3;
    }
  }
  return 0;
}

function utf8LengthRange(text: string, start: number, end: number): number {
  let bytes = 0;
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < end) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function utf8Length(text: string): number {
  return utf8LengthRange(text, 0, text.length);
}

/**
 * Counts how many subword tokens `splitWordIntoSubwords` would emit for `text[bodyStart..bodyEnd]`
 * using index arithmetic with zero string or array allocations.
 */
function countWordSubwords(
  text: string,
  bodyStart: number,
  bodyEnd: number,
  cfg: ProfileConfig,
): number {
  let count = 0;
  let pos = bodyStart;
  while (pos < bodyEnd) {
    const c = text.charCodeAt(pos);
    let partLen: number;
    let isUpperBurst = false;

    if (isAsciiUpper(c)) {
      let upperEnd = pos + 1;
      while (upperEnd < bodyEnd && isAsciiUpper(text.charCodeAt(upperEnd))) {
        upperEnd++;
      }
      const upperLen = upperEnd - pos;
      if (upperEnd < bodyEnd && isAsciiLower(text.charCodeAt(upperEnd))) {
        if (upperLen >= 2) {
          // Matches [A-Z]+(?=[A-Z][a-z])
          partLen = upperLen - 1;
          isUpperBurst = partLen >= 4;
          pos = upperEnd - 1;
        } else {
          // Matches [A-Z]?[a-z]+
          let lowerEnd = upperEnd + 1;
          while (lowerEnd < bodyEnd && isAsciiLower(text.charCodeAt(lowerEnd))) {
            lowerEnd++;
          }
          partLen = lowerEnd - pos;
          pos = lowerEnd;
        }
      } else {
        // Matches [A-Z]+
        partLen = upperLen;
        isUpperBurst = partLen >= 4;
        pos = upperEnd;
      }
    } else if (isAsciiLower(c)) {
      // Matches [A-Z]?[a-z]+
      let lowerEnd = pos + 1;
      while (lowerEnd < bodyEnd && isAsciiLower(text.charCodeAt(lowerEnd))) {
        lowerEnd++;
      }
      partLen = lowerEnd - pos;
      pos = lowerEnd;
    } else {
      // Matches [^\s] (single UTF-16 code unit)
      count += 1;
      pos += 1;
      continue;
    }

    const maxLen = isUpperBurst ? Math.max(4, cfg.maxSingleWordLen - 4) : cfg.maxSingleWordLen;
    if (partLen <= maxLen) {
      count += 1;
    } else {
      const remaining = partLen - Math.min(cfg.subwordChunk + 1, partLen);
      count += 1 + (remaining > 0 ? Math.ceil(remaining / cfg.subwordChunk) : 0);
    }
  }
  return count;
}

/**
 * Splits a Latin/alphabetic word (with optional leading space) into BPE-like subwords.
 * Handles camelCase transitions and long technical identifiers cleanly.
 */
function splitWordIntoSubwords(
  raw: string,
  cfg: ProfileConfig,
): Array<{ text: string; kind: TokenKind }> {
  const hasLeadingSpace = raw.startsWith(' ');
  const prefix = hasLeadingSpace ? ' ' : '';
  const body = hasLeadingSpace ? raw.slice(1) : raw;

  // Split camelCase / PascalCase / ALLCAPS transitions (e.g. "fetchUserData" -> ["fetch", "User", "Data"])
  const camelParts = body.match(/[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|[^\s]/g) ?? [body];
  const segments: Array<{ text: string; kind: TokenKind }> = [];

  for (let p = 0; p < camelParts.length; p++) {
    const part = camelParts[p]!;
    const partWithSpace = p === 0 ? prefix + part : part;
    const isUpperBurst = part.length >= 4 && part === part.toUpperCase() && /[A-Z]/.test(part);
    const maxLen = isUpperBurst ? Math.max(4, cfg.maxSingleWordLen - 4) : cfg.maxSingleWordLen;

    if (part.length <= maxLen) {
      segments.push({
        text: partWithSpace,
        kind: p === 0 ? 'word' : 'subword',
      });
    } else {
      // Split long words into subword chunks
      let offset = 0;
      let chunkIdx = 0;
      while (offset < part.length) {
        const take =
          chunkIdx === 0 ? Math.min(cfg.subwordChunk + 1, part.length) : cfg.subwordChunk;
        const slice = part.slice(offset, offset + take);
        segments.push({
          text: p === 0 && chunkIdx === 0 ? prefix + slice : slice,
          kind: p === 0 && chunkIdx === 0 ? 'word' : 'subword',
        });
        offset += take;
        chunkIdx++;
      }
    }
  }

  return segments;
}

interface RawTokenizeResult {
  total: number;
  visual: TokenSpan[];
}

/**
 * Tokenizes text into approximate BPE / SentencePiece spans.
 * Always computes exact `total` across the entire string while capping `visual` at `maxVisual`.
 */
export function tokenizeText(
  text: string,
  profile: TokenizerProfile,
  maxVisual = MAX_VISUAL_TOKENS,
): RawTokenizeResult {
  if (text.length === 0) {
    return { total: 0, visual: [] };
  }

  const cfg = PROFILE_CONFIGS[profile];
  const visual: TokenSpan[] = [];
  let total = 0;
  let cjkCounter = 0;

  const push = (piece: string, kind: TokenKind, extraVirtualTokens = 0) => {
    total += 1 + extraVirtualTokens;
    if (visual.length < maxVisual) {
      visual.push({
        index: total - extraVirtualTokens,
        text: piece,
        kind,
        bytes: utf8Length(piece),
      });
    }
  };

  let i = 0;
  const len = text.length;

  while (i < len) {
    const code = text.charCodeAt(i);
    const collect = visual.length < maxVisual;

    // 1. Newlines (\r\n or \n or \r)
    if (code === 13 && i + 1 < len && text.charCodeAt(i + 1) === 10) {
      if (collect) push('\r\n', 'newline');
      else total += 1;
      i += 2;
      continue;
    }
    if (code === 10 || code === 13) {
      // Merge consecutive newlines up to 2 (common BPE token "\n\n")
      if (
        code === 10 &&
        i + 1 < len &&
        text.charCodeAt(i + 1) === 10 &&
        profile !== 'sentencepiece'
      ) {
        if (collect) push('\n\n', 'newline');
        else total += 1;
        i += 2;
      } else {
        if (collect) push(code === 10 ? '\n' : '\r', 'newline');
        else total += 1;
        i += 1;
      }
      continue;
    }

    // 2. Contractions ('s, 't, 're, 've, 'm, 'll, 'd)
    if (code === 39) {
      const matchLen = matchContractionLength(text, i, len);
      if (matchLen > 0) {
        if (collect) push(text.slice(i, i + matchLen), 'word');
        else total += 1;
        i += matchLen;
        continue;
      }
    }

    // 3. Horizontal whitespace (spaces & tabs)
    if (code === 32 || code === 9) {
      let end = i + 1;
      while (end < len) {
        const wc = text.charCodeAt(end);
        if (wc !== 32 && wc !== 9) break;
        end++;
      }
      const runLen = end - i;

      // Single space before a Latin word merges into the word (BPE Ġ prefix behavior)
      if (
        cfg.mergeLeadingSpace &&
        runLen === 1 &&
        code === 32 &&
        end < len &&
        isNonCjkLetterUnit(text, end)
      ) {
        let wordEnd = end + 1;
        while (wordEnd < len && isNonCjkLetterUnit(text, wordEnd)) {
          wordEnd++;
        }
        if (collect) {
          const pieces = splitWordIntoSubwords(text.slice(i, wordEnd), cfg);
          for (const piece of pieces) {
            push(piece.text, piece.kind);
          }
        } else {
          total += countWordSubwords(text, end, wordEnd, cfg);
        }
        i = wordEnd;
        continue;
      }

      // Indentation or space runs: modern/code BPE merges up to 4 or 8 spaces per token
      if (cfg.mergeIndentRuns && code === 32) {
        const maxSpaceChunk = profile === 'code-bpe' ? 8 : 4;
        const canMergeTrailing =
          cfg.mergeLeadingSpace && end < len && isNonCjkLetterUnit(text, end);
        let pos = i;
        while (pos < end) {
          // If the very last single space precedes a Latin word, leave it to merge on next step
          if (canMergeTrailing && end - pos === 1) {
            break;
          }
          const take = Math.min(maxSpaceChunk, end - pos);
          // Avoid consuming the last single space if it can merge with a following word
          const nextRemaining = end - (pos + take);
          const adjustedTake =
            nextRemaining === 0 && take > 1 && canMergeTrailing ? take - 1 : take;
          if (visual.length < maxVisual) {
            push(text.slice(pos, pos + adjustedTake), 'whitespace');
          } else {
            total += 1;
          }
          pos += adjustedTake;
        }
        i = pos;
        continue;
      }

      // Tabs or SentencePiece whitespace: emit one token per tab or small run of 2 spaces
      let pos = i;
      while (pos < end) {
        if (text.charCodeAt(pos) === 9) {
          if (visual.length < maxVisual) push('\t', 'whitespace');
          else total += 1;
          pos += 1;
        } else {
          const take = Math.min(2, end - pos);
          if (visual.length < maxVisual) push(text.slice(pos, pos + take), 'whitespace');
          else total += 1;
          pos += take;
        }
      }
      i = end;
      continue;
    }

    // 4. Digits (1-3 digit chunking for BPE, 1-digit for SentencePiece)
    if (isAsciiDigit(code)) {
      let end = i + 1;
      while (end < len && isAsciiDigit(text.charCodeAt(end))) {
        end++;
      }
      if (collect) {
        let pos = i;
        while (pos < end) {
          const take = Math.min(cfg.digitGroup, end - pos);
          push(text.slice(pos, pos + take), 'number');
          pos += take;
        }
      } else {
        total += Math.ceil((end - i) / cfg.digitGroup);
      }
      i = end;
      continue;
    }

    // 5. Fast-path ASCII letters (skip codePointAt, slice, CJK, and emoji checks)
    if (code < 0x80) {
      if (isAsciiLetter(code)) {
        let end = i + 1;
        while (end < len) {
          const nc = text.charCodeAt(end);
          if (nc < 0x80) {
            if (isAsciiLetter(nc)) {
              end++;
              continue;
            }
            break;
          }
          const nextCp = text.codePointAt(end)!;
          const nextLen = nextCp > 0xffff ? 2 : 1;
          const nextStr = text.slice(end, end + nextLen);
          if (RE_LATIN_OR_LETTER.test(nextStr) && !RE_CJK_CHAR.test(nextStr)) {
            end += nextLen;
          } else {
            break;
          }
        }
        if (collect) {
          const pieces = splitWordIntoSubwords(text.slice(i, end), cfg);
          for (const piece of pieces) {
            push(piece.text, piece.kind);
          }
        } else {
          total += countWordSubwords(text, i, end, cfg);
        }
        i = end;
        continue;
      }

      // '#' (35) and '*' (42) match \p{Emoji_Component} (keycap bases)
      if (code === 35 || code === 42) {
        let end = i + 1;
        while (end < len) {
          const nextCp = text.codePointAt(end)!;
          const nextLen = nextCp > 0xffff ? 2 : 1;
          if (nextCp === 0xfe0f || nextCp === 0x200d || (nextCp >= 0x1f3fb && nextCp <= 0x1f3ff)) {
            end += nextLen;
            if (nextCp === 0x200d && end < len) {
              const joinedCp = text.codePointAt(end)!;
              end += joinedCp > 0xffff ? 2 : 1;
            }
          } else {
            break;
          }
        }
        const byteCount = utf8LengthRange(text, i, end);
        const approxTokens = Math.max(1, Math.round(byteCount / 2.2));
        if (collect) push(text.slice(i, end), 'emoji', approxTokens - 1);
        else total += approxTokens;
        i = end;
        continue;
      }

      // 6. Compound code operators (===, =>, !==, ::, etc.)
      if (cfg.mergeCodeOperators && IS_OP_START[code]) {
        if (i + 3 <= len) {
          const tri = text.slice(i, i + 3);
          if (CODE_OPERATORS.has(tri)) {
            if (collect) push(tri, 'punctuation');
            else total += 1;
            i += 3;
            continue;
          }
        }
        if (i + 2 <= len) {
          const bi = text.slice(i, i + 2);
          if (CODE_OPERATORS.has(bi)) {
            if (collect) push(bi, 'punctuation');
            else total += 1;
            i += 2;
            continue;
          }
        }
      }

      // 7. ASCII punctuation runs (e.g. "---", "...")
      let punctEnd = i + 1;
      if (cfg.maxPunctRun > 1) {
        while (
          punctEnd < len &&
          punctEnd - i < cfg.maxPunctRun &&
          text.charCodeAt(punctEnd) === code
        ) {
          punctEnd++;
        }
      }
      if (collect) push(text.slice(i, punctEnd), 'punctuation');
      else total += 1;
      i = punctEnd;
      continue;
    }

    // Non-ASCII: Read full Unicode code point for CJK, emoji, and non-BMP characters
    const cp = text.codePointAt(i)!;
    const cpLen = cp > 0xffff ? 2 : 1;
    const charStr = text.slice(i, i + cpLen);

    // 5a. CJK ideographs / kana / hangul
    if (RE_CJK_CHAR.test(charStr)) {
      cjkCounter++;
      const extra = cfg.cjkExtraSplitEvery > 0 && cjkCounter % cfg.cjkExtraSplitEvery === 0 ? 1 : 0;
      if (collect) push(charStr, 'cjk', extra);
      else total += 1 + extra;
      i += cpLen;
      continue;
    }

    // 5b. Emoji / astral pictographics (often 2-3 UTF-8 bytes -> 2 tokens in BPE)
    if (cp > 0xffff || RE_EMOJI_OR_SYMBOL.test(charStr)) {
      // Capture variation selectors / ZWJ sequences as one visual span with realistic byte-based token cost
      let end = i + cpLen;
      while (end < len) {
        const nextCp = text.codePointAt(end)!;
        const nextLen = nextCp > 0xffff ? 2 : 1;
        if (nextCp === 0xfe0f || nextCp === 0x200d || (nextCp >= 0x1f3fb && nextCp <= 0x1f3ff)) {
          end += nextLen;
          if (nextCp === 0x200d && end < len) {
            const joinedCp = text.codePointAt(end)!;
            end += joinedCp > 0xffff ? 2 : 1;
          }
        } else {
          break;
        }
      }
      const byteCount = utf8LengthRange(text, i, end);
      // Multi-byte emoji typically consume ~2 tokens per 4-byte codepoint in UTF-8 BPE
      const approxTokens = Math.max(1, Math.round(byteCount / 2.2));
      if (collect) push(text.slice(i, end), 'emoji', approxTokens - 1);
      else total += approxTokens;
      i = end;
      continue;
    }

    // 5c. Non-ASCII alphabetic / Latin words
    if (RE_LATIN_OR_LETTER.test(charStr)) {
      let end = i + cpLen;
      while (end < len) {
        const nc = text.charCodeAt(end);
        if (nc < 0x80) {
          if (isAsciiLetter(nc)) {
            end++;
            continue;
          }
          break;
        }
        const nextCp = text.codePointAt(end)!;
        const nextLen = nextCp > 0xffff ? 2 : 1;
        const nextStr = text.slice(end, end + nextLen);
        if (RE_LATIN_OR_LETTER.test(nextStr) && !RE_CJK_CHAR.test(nextStr)) {
          end += nextLen;
        } else {
          break;
        }
      }
      if (collect) {
        const pieces = splitWordIntoSubwords(text.slice(i, end), cfg);
        for (const piece of pieces) {
          push(piece.text, piece.kind);
        }
      } else {
        total += countWordSubwords(text, i, end, cfg);
      }
      i = end;
      continue;
    }

    // 7. Non-ASCII punctuation runs
    let punctEnd = i + cpLen;
    if (cfg.maxPunctRun > 1) {
      while (
        punctEnd < len &&
        punctEnd - i < cfg.maxPunctRun &&
        text.charCodeAt(punctEnd) === code
      ) {
        punctEnd++;
      }
    }
    if (collect) push(text.slice(i, punctEnd), 'punctuation');
    else total += 1;
    i = punctEnd;
  }

  return { total, visual };
}

export function resolveContextLimit(
  options: Pick<Options, 'contextWindow' | 'customContext'>,
): number {
  if (options.contextWindow === 'custom') {
    const raw = Number.isFinite(options.customContext) ? options.customContext : 64000;
    return Math.max(128, Math.round(raw));
  }
  return Number(options.contextWindow);
}

export function formatVisibleToken(text: string, showWhitespace: boolean): string {
  if (!showWhitespace) {
    return text.replace(/\r\n/g, '↵\n').replace(/\n/g, '↵\n').replace(/\r/g, '↵');
  }
  return text
    .replace(/\r\n/g, '↵\n')
    .replace(/\n/g, '↵\n')
    .replace(/\r/g, '↵')
    .replace(/\t/g, '→')
    .replace(/ /g, '·');
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0.00';
  if (amount < 0.0001) return '<$0.0001';
  if (amount < 0.01) return `$${amount.toFixed(5)}`;
  if (amount < 1) return `$${amount.toFixed(4)}`;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

export function tokenKindLabel(kind: TokenKind): string {
  switch (kind) {
    case 'word':
      return s.kindWord;
    case 'subword':
      return s.kindSubword;
    case 'number':
      return s.kindNumber;
    case 'punctuation':
      return s.kindPunctuation;
    case 'whitespace':
      return s.kindWhitespace;
    case 'newline':
      return s.kindNewline;
    case 'cjk':
      return s.kindCjk;
    case 'emoji':
      return s.kindEmoji;
  }
}

function measureTextStats(text: string): { words: number; lines: number; utf8Bytes: number } {
  const len = text.length;
  if (len === 0) return { words: 0, lines: 0, utf8Bytes: 0 };

  let words = 0;
  let lines = 1;
  let utf8Bytes = 0;
  let inWord = false;

  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      utf8Bytes += 1;
      if (code === 0x0d) {
        lines++;
        inWord = false;
        if (i + 1 < len && text.charCodeAt(i + 1) === 0x0a) {
          utf8Bytes += 1;
          i++;
        }
      } else if (code === 0x0a) {
        lines++;
        inWord = false;
      } else if (code === 0x20 || (code >= 0x09 && code <= 0x0c)) {
        inWord = false;
      } else if (!inWord) {
        words++;
        inWord = true;
      }
      continue;
    }

    if (code < 0x800) {
      utf8Bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        utf8Bytes += 4;
        i++;
        if (!inWord) {
          words++;
          inWord = true;
        }
        continue;
      }
      utf8Bytes += 3;
    } else {
      utf8Bytes += 3;
    }

    if (isWhitespaceCode(code)) {
      inWord = false;
    } else if (!inWord) {
      words++;
      inWord = true;
    }
  }

  return { words, lines, utf8Bytes };
}

export function countWords(text: string): number {
  const len = text.length;
  let words = 0;
  let inWord = false;
  for (let i = 0; i < len; i++) {
    if (isWhitespaceCode(text.charCodeAt(i))) {
      inWord = false;
    } else if (!inWord) {
      words++;
      inWord = true;
    }
  }
  return words;
}

export function countLines(text: string): number {
  const len = text.length;
  if (len === 0) return 0;
  let lines = 1;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x0d) {
      lines++;
      if (i + 1 < len && text.charCodeAt(i + 1) === 0x0a) i++;
    } else if (code === 0x0a) {
      lines++;
    }
  }
  return lines;
}

export function analyzePromptText(text: string, profile: TokenizerProfile): PromptTextAnalysis {
  const characters = text.length;
  const { words, lines, utf8Bytes } = measureTextStats(text);

  const activeResult = tokenizeText(text, profile, MAX_VISUAL_TOKENS);
  const tokenCount = activeResult.total;
  const truncatedTokens = Math.max(0, tokenCount - activeResult.visual.length);

  const profiles: ProfileSummary[] = ALL_PROFILES.map((p) => {
    const count = p === profile ? tokenCount : tokenizeText(text, p, 0).total;
    return {
      profile: p,
      label: TOKENIZER_LABELS[p],
      tokens: count,
      charsPerToken: count > 0 ? characters / count : 0,
    };
  });

  return {
    profile,
    tokenCount,
    characters,
    words,
    lines,
    utf8Bytes,
    charsPerToken: tokenCount > 0 ? characters / tokenCount : 0,
    tokensPerWord: words > 0 ? tokenCount / words : 0,
    tokens: activeResult.visual,
    truncatedTokens,
    profiles,
  };
}

export function computePromptEstimates(
  textAnalysis: PromptTextAnalysis,
  options: EstimateOptions,
): PromptAnalysis {
  const { tokenCount } = textAnalysis;
  const limit = resolveContextLimit(options);
  const outputTokens = Math.max(
    0,
    Math.round(Number.isFinite(options.expectedOutputTokens) ? options.expectedOutputTokens : 0),
  );
  const used = tokenCount + outputTokens;
  const remaining = limit - used;
  const percent = limit > 0 ? (used / limit) * 100 : 0;
  const inputPercent = limit > 0 ? Math.min(100, (tokenCount / limit) * 100) : 0;
  const outputPercent = limit > 0 ? Math.min(100 - inputPercent, (outputTokens / limit) * 100) : 0;
  const status: ContextAnalysis['status'] = used > limit ? 'over' : percent >= 80 ? 'warn' : 'ok';

  const inputRate = Math.max(0, Number.isFinite(options.inputRate) ? options.inputRate : 0);
  const outputRate = Math.max(0, Number.isFinite(options.outputRate) ? options.outputRate : 0);
  const requests = Math.max(
    1,
    Math.round(Number.isFinite(options.requests) ? options.requests : 1),
  );
  const inputCost = (tokenCount / 1_000_000) * inputRate;
  const outputCost = (outputTokens / 1_000_000) * outputRate;
  const perRequest = inputCost + outputCost;
  const totalCost = perRequest * requests;

  return {
    ...textAnalysis,
    context: {
      limit,
      inputTokens: tokenCount,
      outputTokens,
      used,
      remaining,
      percent,
      inputPercent,
      outputPercent,
      status,
    },
    cost: {
      inputRate,
      outputRate,
      requests,
      inputCost,
      outputCost,
      perRequest,
      totalCost,
    },
  };
}

export function analyzePrompt(text: string, options: Options): PromptAnalysis {
  return computePromptEstimates(analyzePromptText(text, options.tokenizer), options);
}

export function buildSummaryReport(analysis: PromptAnalysis): string {
  const lines = [
    s.reportTitle,
    `${s.reportEncoding}: ${TOKENIZER_LABELS[analysis.profile]}`,
    `${s.reportInputTokens}: ${formatInteger(analysis.tokenCount)}`,
    `${s.reportOutputTokens}: ${formatInteger(analysis.context.outputTokens)}`,
    `${s.reportTotalTokens}: ${formatInteger(analysis.context.used)} / ${formatInteger(analysis.context.limit)} (${analysis.context.percent.toFixed(1)}%)`,
    `${s.reportCharacters}: ${formatInteger(analysis.characters)}`,
    `${s.reportWords}: ${formatInteger(analysis.words)}`,
    `${s.reportUtf8Bytes}: ${formatInteger(analysis.utf8Bytes)}`,
    `${s.reportCostPerRequest}: ${formatUsd(analysis.cost.perRequest)}`,
  ];
  if (analysis.cost.requests > 1) {
    lines.push(
      `${s.reportBatchCost(formatInteger(analysis.cost.requests))}: ${formatUsd(analysis.cost.totalCost)}`,
    );
  }
  return lines.join('\n');
}
