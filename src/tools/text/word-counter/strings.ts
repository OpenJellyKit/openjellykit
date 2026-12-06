import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/word-counter', {
  includeCommonWordsIn: 'Include common words in the frequency table',
  aWorkbenchEarnsIts:
    "A workbench earns its place by being there when you need it. The best ones are plain: a flat surface, good light, and the few tools you reach for every day within arm's length.\n\nSoftware can work the same way. Small, well-made tools that each do one job are easier to trust than a single program that tries to do everything. You learn where each one lives, and after a while you stop thinking about the tools at all and think only about the work.",
  text: 'Text',
  typeOrPasteYourText: 'Type or paste your text',
  counts: 'Counts',
  startTypingToSee: 'Start typing to see word, character and sentence counts.',
  aAboutAfterAll:
    'a about after all also am an and any are as at be because been but by can could did do does for from get had has\n  have he her him his how i if in into is it its just like me more my no not of on one or our out she so some than that\n  the their them then there these they this to up us was we were what when which who will with would you your',
  sec: (value: number) => `${value} sec`,
  min: (seconds: string) => `${seconds} min`,
  words: 'Words',
  characters: 'Characters',
  withoutSpaces: 'Without spaces',
  sentences: 'Sentences',
  paragraphs: 'Paragraphs',
  lines: 'Lines',
  timeAndShape: 'Time and shape',
  readingTime: 'Reading time',
  atWordsPerMinute: (READING_WPM: number) => `At ${READING_WPM} words per minute`,
  speakingTime: 'Speaking time',
  atWordsPerMinute2: (SPEAKING_WPM: number) => `At ${SPEAKING_WPM} words per minute`,
  averageWordLength: 'Average word length',
  characters2: (averageWordLength: string) => `${averageWordLength} characters`,
  longestWord: 'Longest word',
  mostUsedWords: 'Most used words',
  mostUsedWordsExcludingCommon: 'Most used words, excluding common ones',
  word: 'Word',
  count: 'Count',
  share: 'Share',
});
