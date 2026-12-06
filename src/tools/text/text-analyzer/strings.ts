import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/text-analyzer', {
  inputLabel: 'Text',
  placeholder: 'Type or paste your text, or open a text file',
  fileTitle: 'Or open a text file',
  resultTitle: 'Analysis',
  emptyHint: 'Add some text to see its counts, readability and reading time.',
  sample:
    'Most people do not read a web page; they scan it. Their eyes jump from heading to heading, catch the first words of a paragraph and move on. If the point is buried in the fourth sentence, it is missed.\n\nThat is why plain writing works. Short sentences carry one idea each. Familiar words are recognised at a glance, while long, abstract ones slow the reader down and make them guess at what was meant.\n\nNone of this means writing for children. It means respecting the time of a busy reader. Say the important thing first, cut what does not help, and read the result aloud before you publish it.',

  report: 'Report',
  reportFull: 'Full report',
  reportCharacters: 'Characters',
  reportLines: 'Lines',
  reportParagraphs: 'Paragraphs',
  reportSentences: 'Sentences',
  reportReading: 'Reading time',
  readingWpm: 'Reading speed',
  speakingWpm: 'Speaking speed',
  wordsPerMinuteUnit: 'wpm',
  includeCommon: 'Include common words in the word list',

  durationSeconds: (seconds: number) => `${seconds} sec`,
  durationMinutes: (minutes: number, seconds: number) =>
    seconds ? `${minutes} min ${seconds} sec` : `${minutes} min`,
  durationHours: (hours: number, minutes: number) =>
    minutes ? `${hours} hr ${minutes} min` : `${hours} hr`,

  words: 'Words',
  uniqueWords: 'Unique words',
  characters: 'Characters',
  withoutSpaces: 'Without spaces',
  sentences: 'Sentences',
  paragraphs: 'Paragraphs',
  lines: 'Lines',
  readingTime: 'Reading time',
  speakingTime: 'Speaking time',
  atPace: (wordsPerMinute: number) => `At ${formatNumber(wordsPerMinute, 0)} words per minute`,

  summaryFull: (words: number, sentences: number) =>
    `${pluralize(words, 'word')} in ${pluralize(sentences, 'sentence')}.`,
  summaryCharacters: (characters: number) => `${pluralize(characters, 'character')}.`,
  summaryLines: (total: number, blank: number) =>
    `${pluralize(total, 'line')}, ${formatNumber(blank, 0)} of them blank.`,
  summaryParagraphs: (paragraphs: number) => `${pluralize(paragraphs, 'paragraph')}.`,
  summarySentences: (sentences: number) => `${pluralize(sentences, 'sentence')}.`,
  summaryReading: (reading: string, speaking: string) =>
    `About ${reading} to read and ${speaking} to say aloud.`,
  noWords: 'There are no words in this text yet.',

  readabilityTitle: 'Readability',
  fleschEase: 'Flesch reading ease',
  fleschKincaid: 'Flesch–Kincaid grade',
  gunningFog: 'Gunning fog index',
  smog: 'SMOG grade',
  colemanLiau: 'Coleman–Liau index',
  ari: 'Automated readability index',
  gradeHint: 'US school grade',
  smogHint: 'US school grade; meant for 30 sentences or more',
  bandVeryEasy: 'Very easy',
  bandEasy: 'Easy',
  bandFairlyEasy: 'Fairly easy',
  bandStandard: 'Plain English',
  bandFairlyDifficult: 'Fairly difficult',
  bandDifficult: 'Difficult',
  bandVeryDifficult: 'Very difficult',
  readabilityNote:
    'Readability formulas were designed for English. Syllables are counted by rule, so treat every score as an estimate.',
  noReadability: 'Readability needs at least one sentence with a word in it.',

  shapeTitle: 'Shape',
  wordsPerSentence: 'Average words per sentence',
  syllablesPerWord: 'Average syllables per word',
  averageWordLength: 'Average word length',
  charactersValue: (value: string) => `${value} characters`,
  longestWord: 'Longest word',

  topWordsTitle: 'Most used words',
  topWordsTitleExcluding: 'Most used words, common words left out',
  word: 'Word',
  count: 'Count',
  share: 'Share',
  percent: (value: string) => `${value}%`,

  breakdownTitle: 'What the characters are',
  letters: 'Letters',
  digits: 'Digits',
  spaces: 'Spaces and line breaks',
  punctuation: 'Punctuation',
  other: 'Emoji and other symbols',
  encodingTitle: 'Stored size',
  codePoints: 'Unicode code points',
  codePointsHint: 'What most programming languages call characters',
  utf16: 'UTF-16 code units',
  utf16Hint: 'What JavaScript and many form limits count',
  utf8: 'UTF-8 bytes',
  utf8Hint: 'Size when saved as a UTF-8 file',
  charactersNote:
    'A character here is what a reader sees as one: an emoji with a skin tone, a flag or an accented letter counts once, even though it is stored as several code points.',

  nonEmptyLines: 'Non-empty lines',
  blankLines: 'Blank lines',
  longestLine: 'Longest line',
  longestLineValue: (number: number, characters: number) =>
    `Line ${formatNumber(number, 0)}, ${pluralize(characters, 'character')}`,
  averageLineLength: 'Average length of a non-empty line',
  endsWithBreak: 'Ends with a line break',
  yes: 'Yes',
  no: 'No',
  lineEndings: 'Line endings',
  endingsValue: (lf: number, crlf: number, cr: number) =>
    [
      lf ? `LF ${formatNumber(lf, 0)}` : '',
      crlf ? `CRLF ${formatNumber(crlf, 0)}` : '',
      cr ? `CR ${formatNumber(cr, 0)}` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'None',
  longestLineTitle: 'The longest line',
  linesNote:
    'A text that ends with a line break has an empty last line, as in a text editor; tools such as wc -l count one line fewer.',

  averageWordsPerParagraph: 'Average words per paragraph',
  longestParagraph: 'Longest paragraph',
  paragraphValue: (number: number, words: number) =>
    `Paragraph ${formatNumber(number, 0)}, ${pluralize(words, 'word')}`,
  paragraphTableTitle: 'Words per paragraph',
  paragraphNumber: 'Paragraph',
  sentenceNumber: 'Sentence',
  startsWith: 'Starts with',
  sentencesColumn: 'Sentences',
  wordsColumn: 'Words',
  shownFirst: (shown: number, total: number) =>
    `The table shows the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)}.`,
  ellipsis: (text: string) => `${text}…`,

  longestSentence: 'Longest sentence',
  shortestSentence: 'Shortest sentence',
  sentenceValue: (number: number, words: number) =>
    `Sentence ${formatNumber(number, 0)}, ${pluralize(words, 'word')}`,
  sentenceTableTitle: 'Words per sentence',
  sentencesNote:
    'Sentences end at a full stop, question mark or exclamation mark, and at a line that ends without one, such as a heading. An abbreviation followed by a capital letter (“Dr. Smith”) can be read as a sentence end.',

  readingNote:
    'Adults typically read 200 to 300 words a minute in silence and speak 120 to 160 a minute when presenting. Set the speeds to match the reader or speaker.',
});
