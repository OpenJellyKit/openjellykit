import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/ai-token-counter', {
  promptPane: 'Prompt & text',
  inputLabel: 'Prompt or text to count',
  inputPlaceholder: 'Paste a prompt, system message, JSON payload, or source code…',
  uploadFile: 'Load file',
  uploadFileHint: 'Load a local text, Markdown, JSON, or code file',
  clear: 'Clear',
  samplesLabel: 'Samples:',
  sampleProse: 'Prompt',
  sampleCode: 'Code',
  sampleJson: 'JSON',
  sampleProseText:
    'You are a careful technical reviewer.\n\nSummarize the architectural trade-offs in three bullet points:\n1. Latency and cold-start overhead on low-powered devices.\n2. Offline reliability when local caches expire.\n3. Long-term maintenance cost for zero-dependency modules.\n\nKeep each bullet under 35 words and cite concrete numbers where available.',
  sampleCodeText:
    'export function chunkArray<T>(items: readonly T[], size: number): T[][] {\n  if (size <= 0) throw new RangeError("Chunk size must be positive");\n  const result: T[][] = [];\n  for (let i = 0; i < items.length; i += size) {\n    result.push(items.slice(i, i + size));\n  }\n  return result;\n}\n',
  sampleJsonText:
    '{\n  "task": "extract_invoice_fields",\n  "strict": true,\n  "schema": {\n    "invoiceNumber": "INV-2026-0419",\n    "currency": "USD",\n    "lineItems": [\n      { "description": "Annual platform license", "qty": 2, "unitPrice": 240.00 },\n      { "description": "Priority onboarding", "qty": 1, "unitPrice": 150.00 }\n    ]\n  }\n}',

  tokenizerLabel: 'Encoding family',
  tokenizerModern: 'Modern BPE (~200K)',
  tokenizerClassic: 'Classic BPE (~100K)',
  tokenizerSentencePiece: 'SentencePiece (~32K)',
  tokenizerCode: 'Code BPE',
  tokenizerModernHint:
    'Compact ~200K vocabulary with 3-digit number grouping and efficient CJK coverage.',
  tokenizerClassicHint:
    'Classic ~100K vocabulary; slightly more subword splits on long terms and CJK.',
  tokenizerSentencePieceHint:
    'Smaller ~32K–64K vocabulary; single-digit number splitting and finer word pieces.',
  tokenizerCodeHint: 'Syntax-aware BPE keeping multi-space indents and compound operators merged.',

  statTokens: 'Tokens',
  statCharsWords: 'Chars / words',
  statContext: 'Context used',
  statEstCost: 'Est. cost',
  statApproxTag: 'Approx.',
  charsWordsValue: (chars: string, words: string) => `${chars} / ${words}`,
  perTokenDetail: (charsPerToken: string, bytes: string) =>
    `${charsPerToken} chars/token · ${bytes}`,
  linesWordsDetail: (lines: number) => `${lines} ${lines === 1 ? 'line' : 'lines'}`,
  costBatchDetail: (requests: string) => `${requests} ${requests === '1' ? 'request' : 'requests'}`,

  tokenMapPane: 'Visual token map',
  showWhitespace: 'Show spaces & newlines',
  tokenMapEmptyTitle: 'Token boundaries appear here',
  tokenMapEmptyText: 'Type, paste, or load a sample above to inspect individual BPE token pieces.',
  tokenMapHoverHint:
    'Hover or click any token chip to inspect its index, type, and UTF-8 byte length.',
  tokenSelectedSummary: (index: number, kind: string, bytes: number) =>
    `Token #${index} · ${kind} · ${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`,
  tokenAriaLabel: (index: number, kind: string, preview: string) =>
    preview ? `Token ${index} (${kind}): ${preview}` : `Token ${index} (${kind})`,
  tokenTruncatedNotice: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total} tokens to keep the page responsive. Counts, context usage, and cost reflect the full text.`,

  kindWord: 'word',
  kindSubword: 'subword',
  kindNumber: 'number',
  kindPunctuation: 'punctuation',
  kindWhitespace: 'whitespace',
  kindNewline: 'newline',
  kindCjk: 'CJK',
  kindEmoji: 'symbol / emoji',

  contextPane: 'Context window',
  contextWindowLabel: 'Window size',
  context8k: '8K (8,192)',
  context32k: '32K (32,768)',
  context128k: '128K (128,000)',
  context200k: '200K (200,000)',
  context1m: '1M (1,000,000)',
  contextCustom: 'Custom limit',
  customContextLabel: 'Custom context limit',
  tokensUnit: 'tokens',
  contextInputLegend: (count: string) => `Input: ${count}`,
  contextOutputLegend: (count: string) => `Output: ${count}`,
  contextRemaining: (remaining: string) => `${remaining} tokens remaining`,
  contextOverflow: (over: string) => `Over limit by ${over} tokens`,
  contextStatusOk: 'Fits comfortably',
  contextStatusWarn: 'Approaching limit',
  contextStatusOver: 'Exceeds window',

  costPane: 'API cost estimator',
  pricingPresetLabel: 'Pricing tier preset',
  presetEconomy: 'Economy ($0.25 / $1.00 per 1M)',
  presetStandard: 'Standard ($1.25 / $5.00 per 1M)',
  presetFlagship: 'Flagship ($3.00 / $15.00 per 1M)',
  presetReasoning: 'High-reasoning ($10.00 / $30.00 per 1M)',
  presetCustom: 'Custom rates',
  inputRateLabel: 'Input rate',
  outputRateLabel: 'Output rate',
  rateUnit: '$/1M',
  expectedOutputLabel: 'Expected output',
  requestsLabel: 'Requests',
  costInputRow: 'Input cost (per request)',
  costOutputRow: 'Output cost (per request)',
  costPerRequestRow: 'Total per request',
  costBatchRow: (requests: string) => `Total for ${requests} requests`,
  copySummary: 'Copy summary',
  copySummaryWhat: 'Copy token and cost summary',

  comparePane: 'Encoding comparison',
  compareColEncoding: 'Encoding',
  compareColTokens: 'Tokens',
  compareColRatio: 'Chars / tok',
  compareActive: 'Active',

  fileReadError: 'Could not read that file as plain text.',
  fileTooLargeError: (maxMb: number) =>
    `That file is over ${maxMb} MB. Paste an excerpt or load a smaller text file.`,
  estimateNotice:
    'Heuristic BPE estimate (typically within 3–8% of exact model vocabularies) running 100% locally with zero uploads.',

  reportTitle: 'LLM Token & Cost Estimate',
  reportEncoding: 'Encoding',
  reportInputTokens: 'Estimated input tokens',
  reportOutputTokens: 'Expected output tokens',
  reportTotalTokens: 'Combined context tokens',
  reportContextUsage: 'Context window usage',
  reportCharacters: 'Characters',
  reportWords: 'Words',
  reportUtf8Bytes: 'UTF-8 bytes',
  reportCostPerRequest: 'Estimated cost per request',
  reportBatchCost: (requests: string) => `Estimated total (${requests} requests)`,
});
