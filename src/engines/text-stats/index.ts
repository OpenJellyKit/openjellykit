/**
 * Text statistics engine: words, characters, lines, sentences and paragraphs,
 * readability formulas and repetition (frequent words, doubled words,
 * repeated phrases).
 *
 * Used by the text analyzer and its counting routes, the duplicate word
 * finder and the repeated phrase finder. Everything is synchronous and runs
 * in a single pass or two over the text. The functions return figures and
 * spans, never sentences: wording belongs to the tool that shows them.
 *
 * Words, characters and sentences come from the browser's language-aware
 * segmenter (`Intl.Segmenter`) where it exists, with a plainer fallback where
 * it does not.
 */
export {
  graphemeCount,
  hasSegmenter,
  paragraphSpans,
  sentenceSpans,
  splitLines,
  tokensPerSpan,
  wordTokens,
  type SegmentOptions,
  type Span,
  type WordToken,
} from './segment';
export {
  characterStats,
  lineStats,
  secondsFor,
  type CharacterStats,
  type LineStats,
} from './measure';
export {
  easeBand,
  readability,
  readabilityCounts,
  syllables,
  type EaseBand,
  type Readability,
  type ReadabilityCounts,
} from './readability';
export {
  doubledWords,
  isCommonWord,
  rankWords,
  repeatedPhrases,
  uniqueWordCount,
  type DoubledWord,
  type PhraseOptions,
  type RepeatedPhrase,
  type WordFrequency,
} from './repetition';
