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

export interface PromptAnalysis {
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

const UTF8_ENCODER = new TextEncoder();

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

const RE_CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const RE_LATIN_OR_LETTER = /\p{L}/u;
const RE_DIGIT = /[0-9]/;
const RE_CONTRACTION = /^'(?:[sdmtSDMT]|ll|ve|re|LL|VE|RE)(?![\p{L}\p{N}])/u;
const RE_EMOJI_OR_SYMBOL = /[\p{Extended_Pictographic}\p{Emoji_Component}]/u;

function utf8Length(text: string): number {
  return UTF8_ENCODER.encode(text).length;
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
    const ch = text[i]!;

    // 1. Newlines (\r\n or \n)
    if (ch === '\r' && text[i + 1] === '\n') {
      push('\r\n', 'newline');
      i += 2;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      // Merge consecutive newlines up to 2 (common BPE token "\n\n")
      if (ch === '\n' && text[i + 1] === '\n' && profile !== 'sentencepiece') {
        push('\n\n', 'newline');
        i += 2;
      } else {
        push(ch, 'newline');
        i += 1;
      }
      continue;
    }

    // 2. Contractions ('s, 't, 're, 've, 'm, 'll, 'd)
    if (ch === "'") {
      const match = RE_CONTRACTION.exec(text.slice(i, i + 4));
      if (match) {
        push(match[0], 'word');
        i += match[0].length;
        continue;
      }
    }

    // 3. Horizontal whitespace (spaces & tabs)
    if (ch === ' ' || ch === '\t') {
      let end = i;
      while (end < len && (text[end] === ' ' || text[end] === '\t')) {
        end++;
      }
      const runLen = end - i;

      // Single space before a Latin word merges into the word (BPE Ġ prefix behavior)
      if (
        cfg.mergeLeadingSpace &&
        runLen === 1 &&
        ch === ' ' &&
        end < len &&
        RE_LATIN_OR_LETTER.test(text[end]!) &&
        !RE_CJK_CHAR.test(text[end]!)
      ) {
        let wordEnd = end;
        while (
          wordEnd < len &&
          RE_LATIN_OR_LETTER.test(text[wordEnd]!) &&
          !RE_CJK_CHAR.test(text[wordEnd]!)
        ) {
          wordEnd++;
        }
        const pieces = splitWordIntoSubwords(text.slice(i, wordEnd), cfg);
        for (const piece of pieces) {
          push(piece.text, piece.kind);
        }
        i = wordEnd;
        continue;
      }

      // Indentation or space runs: modern/code BPE merges up to 4 or 8 spaces per token
      if (cfg.mergeIndentRuns && ch === ' ') {
        const maxSpaceChunk = profile === 'code-bpe' ? 8 : 4;
        let pos = i;
        while (pos < end) {
          // If the very last single space precedes a Latin word, leave it to merge on next step
          if (
            cfg.mergeLeadingSpace &&
            end - pos === 1 &&
            end < len &&
            RE_LATIN_OR_LETTER.test(text[end]!) &&
            !RE_CJK_CHAR.test(text[end]!)
          ) {
            break;
          }
          const take = Math.min(maxSpaceChunk, end - pos);
          // Avoid consuming the last single space if it can merge with a following word
          const nextRemaining = end - (pos + take);
          const adjustedTake =
            nextRemaining === 0 &&
            take > 1 &&
            cfg.mergeLeadingSpace &&
            end < len &&
            RE_LATIN_OR_LETTER.test(text[end]!) &&
            !RE_CJK_CHAR.test(text[end]!)
              ? take - 1
              : take;
          push(text.slice(pos, pos + adjustedTake), 'whitespace');
          pos += adjustedTake;
        }
        i = pos;
        continue;
      }

      // Tabs or SentencePiece whitespace: emit one token per tab or small run of 2 spaces
      let pos = i;
      while (pos < end) {
        if (text[pos] === '\t') {
          push('\t', 'whitespace');
          pos += 1;
        } else {
          const take = Math.min(2, end - pos);
          push(text.slice(pos, pos + take), 'whitespace');
          pos += take;
        }
      }
      i = end;
      continue;
    }

    // 4. Digits (1-3 digit chunking for BPE, 1-digit for SentencePiece)
    if (RE_DIGIT.test(ch)) {
      let end = i;
      while (end < len && RE_DIGIT.test(text[end]!)) {
        end++;
      }
      let pos = i;
      while (pos < end) {
        const take = Math.min(cfg.digitGroup, end - pos);
        push(text.slice(pos, pos + take), 'number');
        pos += take;
      }
      i = end;
      continue;
    }

    // 5. Read full Unicode code point for CJK, emoji, and non-BMP characters
    const cp = text.codePointAt(i)!;
    const cpLen = cp > 0xffff ? 2 : 1;
    const charStr = text.slice(i, i + cpLen);

    // 5a. CJK ideographs / kana / hangul
    if (RE_CJK_CHAR.test(charStr)) {
      cjkCounter++;
      const extra = cfg.cjkExtraSplitEvery > 0 && cjkCounter % cfg.cjkExtraSplitEvery === 0 ? 1 : 0;
      push(charStr, 'cjk', extra);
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
      const cluster = text.slice(i, end);
      const byteCount = utf8Length(cluster);
      // Multi-byte emoji typically consume ~2 tokens per 4-byte codepoint in UTF-8 BPE
      const approxTokens = Math.max(1, Math.round(byteCount / 2.2));
      push(cluster, 'emoji', approxTokens - 1);
      i = end;
      continue;
    }

    // 5c. Alphabetic / Latin words
    if (RE_LATIN_OR_LETTER.test(charStr)) {
      let end = i + cpLen;
      while (end < len) {
        const nextCp = text.codePointAt(end)!;
        const nextLen = nextCp > 0xffff ? 2 : 1;
        const nextStr = text.slice(end, end + nextLen);
        if (RE_LATIN_OR_LETTER.test(nextStr) && !RE_CJK_CHAR.test(nextStr)) {
          end += nextLen;
        } else {
          break;
        }
      }
      const pieces = splitWordIntoSubwords(text.slice(i, end), cfg);
      for (const piece of pieces) {
        push(piece.text, piece.kind);
      }
      i = end;
      continue;
    }

    // 6. Compound code operators (===, =>, !==, ::, etc.)
    if (cfg.mergeCodeOperators) {
      const tri = text.slice(i, i + 3);
      if (tri.length === 3 && CODE_OPERATORS.has(tri)) {
        push(tri, 'punctuation');
        i += 3;
        continue;
      }
      const bi = text.slice(i, i + 2);
      if (bi.length === 2 && CODE_OPERATORS.has(bi)) {
        push(bi, 'punctuation');
        i += 2;
        continue;
      }
    }

    // 7. Punctuation runs (e.g. "\",", "\":", "})", "---")
    let punctEnd = i + cpLen;
    if (cfg.maxPunctRun > 1) {
      while (
        punctEnd < len &&
        punctEnd - i < cfg.maxPunctRun &&
        text[punctEnd] === ch &&
        !RE_LATIN_OR_LETTER.test(text[punctEnd]!) &&
        !RE_DIGIT.test(text[punctEnd]!) &&
        text[punctEnd] !== ' ' &&
        text[punctEnd] !== '\t' &&
        text[punctEnd] !== '\n' &&
        text[punctEnd] !== '\r'
      ) {
        punctEnd++;
      }
    }
    push(text.slice(i, punctEnd), 'punctuation');
    i = punctEnd;
  }

  return { total, visual };
}

export function resolveContextLimit(options: Options): number {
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

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function countLines(text: string): number {
  if (text.length === 0) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

export function analyzePrompt(text: string, options: Options): PromptAnalysis {
  const characters = text.length;
  const words = countWords(text);
  const lines = countLines(text);
  const utf8Bytes = utf8Length(text);

  const activeResult = tokenizeText(text, options.tokenizer, MAX_VISUAL_TOKENS);
  const tokenCount = activeResult.total;
  const truncatedTokens = Math.max(0, tokenCount - activeResult.visual.length);

  const profiles: ProfileSummary[] = ALL_PROFILES.map((profile) => {
    const count = profile === options.tokenizer ? tokenCount : tokenizeText(text, profile, 0).total;
    return {
      profile,
      label: TOKENIZER_LABELS[profile],
      tokens: count,
      charsPerToken: count > 0 ? characters / count : 0,
    };
  });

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
    profile: options.tokenizer,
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
