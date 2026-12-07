import { describe, expect, it } from 'vitest';
import {
  analyzePrompt,
  analyzePromptText,
  buildSummaryReport,
  computePromptEstimates,
  countLines,
  countWords,
  formatUsd,
  formatVisibleToken,
  MAX_VISUAL_TOKENS,
  resolveContextLimit,
  tokenizeText,
} from './logic';
import type { Options, TokenizerProfile } from './options';

const BASE_OPTIONS: Options = {
  tokenizer: 'modern-bpe',
  contextWindow: '128000',
  customContext: 64000,
  pricingPreset: 'standard',
  inputRate: 1.25,
  outputRate: 5.0,
  expectedOutputTokens: 800,
  requests: 1,
  showWhitespace: false,
};

describe('tokenizeText', () => {
  it('returns zero tokens for empty string', () => {
    const res = tokenizeText('', 'modern-bpe');
    expect(res.total).toBe(0);
    expect(res.visual).toEqual([]);
  });

  it('merges leading spaces into English words and preserves contractions', () => {
    const res = tokenizeText("It's a simple prompt.", 'modern-bpe');
    expect(res.visual.map((t) => t.text)).toEqual(['It', "'s", ' a', ' simple', ' prompt', '.']);
    expect(res.total).toBe(6);
  });

  it('splits numbers into 3-digit groups for BPE and 1-digit tokens for SentencePiece', () => {
    const bpe = tokenizeText('1234567', 'modern-bpe');
    expect(bpe.visual.map((t) => t.text)).toEqual(['123', '456', '7']);
    expect(bpe.total).toBe(3);

    const sp = tokenizeText('1234567', 'sentencepiece');
    expect(sp.visual.map((t) => t.text)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(sp.total).toBe(7);
  });

  it('keeps compound operators and indentation compact in code-bpe', () => {
    const code = '    if (a === b && c => d) {}';
    const codeBpe = tokenizeText(code, 'code-bpe');
    const sp = tokenizeText(code, 'sentencepiece');
    expect(codeBpe.total).toBeLessThan(sp.total);
    expect(codeBpe.visual.some((t) => t.text === '===')).toBe(true);
    expect(codeBpe.visual.some((t) => t.text === '=>')).toBe(true);
  });

  it('splits camelCase and long technical words into subwords', () => {
    const res = tokenizeText('internationalization fetchUserProfile', 'modern-bpe');
    const kinds = res.visual.map((t) => t.kind);
    expect(kinds).toContain('subword');
    expect(res.total).toBeGreaterThanOrEqual(5);
  });

  it('handles CJK text and reflects tighter modern-bpe vs classic-bpe vocabularies', () => {
    const cjk = '今天天气真好，我们去散步吧。';
    const modern = tokenizeText(cjk, 'modern-bpe');
    const classic = tokenizeText(cjk, 'classic-bpe');
    expect(modern.total).toBeGreaterThanOrEqual(12);
    expect(classic.total).toBeGreaterThan(modern.total);
  });

  it('handles astral emoji and ZWJ sequences safely without splitting surrogate pairs', () => {
    const emoji = 'Launch 🚀✨👩‍💻 now!';
    const res = tokenizeText(emoji, 'modern-bpe');
    expect(res.total).toBeGreaterThan(5);
    const emojiSpans = res.visual.filter((t) => t.kind === 'emoji');
    expect(emojiSpans.length).toBeGreaterThanOrEqual(2);
    for (const span of emojiSpans) {
      expect(span.bytes).toBeGreaterThanOrEqual(3);
    }
  });

  it('caps visual tokens at MAX_VISUAL_TOKENS while keeping exact total count', () => {
    const longText = 'hello world '.repeat(1200);
    const res = tokenizeText(longText, 'modern-bpe');
    expect(res.visual.length).toBe(MAX_VISUAL_TOKENS);
    expect(res.total).toBeGreaterThan(2000);
  });
});

describe('analyzePrompt', () => {
  it('computes accurate metrics, profile comparison, context headroom, and API costs', () => {
    const text = 'Summarize the quarterly engineering roadmap in three concise bullet points.';
    const analysis = analyzePrompt(text, BASE_OPTIONS);

    expect(analysis.tokenCount).toBeGreaterThan(8);
    expect(analysis.tokenCount).toBeLessThan(20);
    expect(analysis.words).toBe(10);
    expect(analysis.lines).toBe(1);
    expect(analysis.profiles).toHaveLength(4);
    expect(analysis.context.limit).toBe(128000);
    expect(analysis.context.status).toBe('ok');
    expect(analysis.context.used).toBe(analysis.tokenCount + 800);
    expect(analysis.cost.inputCost).toBeCloseTo((analysis.tokenCount / 1_000_000) * 1.25, 10);
    expect(analysis.cost.outputCost).toBeCloseTo((800 / 1_000_000) * 5.0, 10);
    expect(analysis.cost.totalCost).toBeCloseTo(analysis.cost.perRequest, 10);
  });

  it('flags warn at >=80% and over at >100% context usage', () => {
    const warn = analyzePrompt('hello', {
      ...BASE_OPTIONS,
      contextWindow: '8192',
      expectedOutputTokens: 7000,
    });
    expect(warn.context.status).toBe('warn');

    const over = analyzePrompt('hello', {
      ...BASE_OPTIONS,
      contextWindow: '8192',
      expectedOutputTokens: 9000,
    });
    expect(over.context.status).toBe('over');
    expect(over.context.remaining).toBeLessThan(0);
  });

  it('supports custom context window and multi-request batch cost', () => {
    const custom = analyzePrompt('test prompt', {
      ...BASE_OPTIONS,
      contextWindow: 'custom',
      customContext: 4096,
      inputRate: 2.0,
      outputRate: 10.0,
      expectedOutputTokens: 1000,
      requests: 1000,
    });
    expect(
      resolveContextLimit({ ...BASE_OPTIONS, contextWindow: 'custom', customContext: 4096 }),
    ).toBe(4096);
    expect(custom.context.limit).toBe(4096);
    expect(custom.cost.outputCost).toBeCloseTo(0.01, 6);
    expect(custom.cost.totalCost).toBeGreaterThan(10);
  });

  it('formats visible whitespace tokens and USD values cleanly', () => {
    expect(formatVisibleToken(' hello\t\n', true)).toBe('·hello→↵\n');
    expect(formatVisibleToken(' hello', false)).toBe(' hello');
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(0.00001)).toBe('<$0.0001');
    expect(formatUsd(0.00425)).toBe('$0.00425');
    expect(formatUsd(0.1234)).toBe('$0.1234');
    expect(formatUsd(1234.56)).toBe('$1,234.56');
  });

  it('builds a clean plain-text summary report', () => {
    const analysis = analyzePrompt('Hello world', { ...BASE_OPTIONS, requests: 50 });
    const report = buildSummaryReport(analysis);
    expect(report).toContain('LLM Token & Cost Estimate');
    expect(report).toContain('Modern BPE (~200K)');
    expect(report).toContain('50 requests');
  });

  it('matches zero-allocation count-only totals with visual-span totals across all profiles', () => {
    const corpus = [
      "It's wouldn't THEY'VE I'LL don't 'single 's123",
      'fetchUserData HTTPServerResponse APIURL XMLHttpRequest STRING CONSTANTS INTERNATIONALIZATION',
      '    if (a === b && c !== d || e >= f ?? g?.h) => x **= 2; // --- *** ###',
      '\t\tindented   text\r\n\n\nline\rcafé naïve résumé über',
      '今天天气真好，我们去散步吧。Launch 🚀✨👩‍💻 1234567890!',
    ].join('\n');

    const profiles: TokenizerProfile[] = ['modern-bpe', 'classic-bpe', 'sentencepiece', 'code-bpe'];
    for (const profile of profiles) {
      const full = tokenizeText(corpus, profile, 100_000);
      const countOnly = tokenizeText(corpus, profile, 0);
      const partial = tokenizeText(corpus, profile, 25);
      expect(countOnly.total).toBe(full.total);
      expect(partial.total).toBe(full.total);
      expect(countOnly.visual).toEqual([]);
      expect(partial.visual).toHaveLength(25);
    }
  });

  it('produces identical results via analyzePromptText + computePromptEstimates and accurate text stats', () => {
    const text = '  Hello\tworld\r\ncafé 🚀\n\r';
    const textAnalysis = analyzePromptText(text, BASE_OPTIONS.tokenizer);
    const composed = computePromptEstimates(textAnalysis, BASE_OPTIONS);
    const direct = analyzePrompt(text, BASE_OPTIONS);

    expect(composed).toEqual(direct);
    expect(countWords(text)).toBe(4);
    expect(countWords('   \t\n  ')).toBe(0);
    expect(countLines('')).toBe(0);
    expect(countLines(text)).toBe(4);
    expect(textAnalysis.utf8Bytes).toBe(new TextEncoder().encode(text).length);
  });
});
