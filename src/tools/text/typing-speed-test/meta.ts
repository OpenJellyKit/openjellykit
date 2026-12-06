import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'typing-speed-test',
  category: 'text',
  title: 'Typing Speed Test',
  description:
    'Measure your typing speed in words per minute and your accuracy, with every mistake highlighted as you type.',
  intro:
    'Pick a time limit, start typing the passage, and the clock starts with your first key. Each character turns dark when it is right and is underlined and highlighted when it is wrong, so you can see mistakes the moment you make them.\n\nWhen the time is up, or the passage is finished, you get your speed in words per minute, your raw speed, your accuracy and the number of mistakes, with a table of every run you have done since opening the page. Practise on the built-in passages or paste a text of your own.',
  keywords: [
    'wpm test',
    'words per minute',
    'typing test',
    'keyboard practice',
    'touch typing',
    'typing accuracy',
    'type faster',
  ],
  related: [
    'text/word-counter',
    'text/reading-time-calculator',
    'text/character-counter',
    'text/lorem-ipsum-generator',
  ],
  howItWorks: [
    'A word counts as five characters, spaces and punctuation included, which is the usual convention, so long and short words weigh the same.',
    'Words per minute counts only the characters that match the passage. Raw speed counts every character you typed, right or wrong.',
    'Accuracy counts key presses: a wrong key stays a mistake even after you correct it, so fixing errors helps your speed figure but not your accuracy.',
    'Curly quotes and long dashes in the text are turned into the plain keys you can type, and so is the punctuation a phone keyboard swaps in as you type.',
  ],
  faq: [
    {
      q: 'Are my results saved?',
      a: 'Only while the page is open. The table lists every run since you opened it, and it is cleared when you close or reload the page. Nothing you type is stored or sent anywhere.',
    },
    {
      q: 'What is a good typing speed?',
      a: 'Many people who type every day manage around 35 to 45 words per minute. Practised touch typists often reach 60 to 80, and anything above 100 is unusual. Accuracy matters as much: fast typing with many corrections is slower in real work.',
    },
    {
      q: 'Can I practise on my own text?',
      a: 'Yes. Choose My own text and paste up to 5,000 characters, such as a letter or code comments you type often. Line breaks become spaces, so the whole text is typed as one line.',
    },
    {
      q: 'Why can I not paste into the typing box?',
      a: 'Pasting would end the test without typing anything, so it is turned off in that box. You can still paste your own practice text into the text field above it.',
    },
  ],
});
