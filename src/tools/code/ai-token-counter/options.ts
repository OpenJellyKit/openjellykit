import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const TOKENIZER_LABELS = {
  'modern-bpe': s.tokenizerModern,
  'classic-bpe': s.tokenizerClassic,
  sentencepiece: s.tokenizerSentencePiece,
  'code-bpe': s.tokenizerCode,
} as const;

export type TokenizerProfile = keyof typeof TOKENIZER_LABELS;

export const CONTEXT_WINDOW_LABELS = {
  '8192': s.context8k,
  '32768': s.context32k,
  '128000': s.context128k,
  '200000': s.context200k,
  '1000000': s.context1m,
  custom: s.contextCustom,
} as const;

export type ContextWindowChoice = keyof typeof CONTEXT_WINDOW_LABELS;

export const PRICING_PRESET_LABELS = {
  economy: s.presetEconomy,
  standard: s.presetStandard,
  flagship: s.presetFlagship,
  reasoning: s.presetReasoning,
  custom: s.presetCustom,
} as const;

export type PricingPreset = keyof typeof PRICING_PRESET_LABELS;

export const PRICING_RATES: Record<
  Exclude<PricingPreset, 'custom'>,
  { input: number; output: number }
> = {
  economy: { input: 0.25, output: 1.0 },
  standard: { input: 1.25, output: 5.0 },
  flagship: { input: 3.0, output: 15.0 },
  reasoning: { input: 10.0, output: 30.0 },
};

export const fields = {
  tokenizer: field.select(s.tokenizerLabel, TOKENIZER_LABELS, 'modern-bpe'),
  contextWindow: field.select(s.contextWindowLabel, CONTEXT_WINDOW_LABELS, '128000'),
  customContext: field.number(s.customContextLabel, 64000, {
    min: 128,
    max: 10_000_000,
    step: 1000,
  }),
  pricingPreset: field.select(s.pricingPresetLabel, PRICING_PRESET_LABELS, 'standard'),
  inputRate: field.number(s.inputRateLabel, 1.25, { min: 0, max: 1000, step: 0.05 }),
  outputRate: field.number(s.outputRateLabel, 5.0, { min: 0, max: 1000, step: 0.05 }),
  expectedOutputTokens: field.number(s.expectedOutputLabel, 800, {
    min: 0,
    max: 10_000_000,
    step: 100,
  }),
  requests: field.number(s.requestsLabel, 1, { min: 1, max: 100_000_000, step: 1 }),
  showWhitespace: field.toggle(s.showWhitespace, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
