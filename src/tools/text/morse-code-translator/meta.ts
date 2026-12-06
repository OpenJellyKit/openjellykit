import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'morse-code-translator',
  category: 'text',
  title: 'Morse Code Translator',
  description:
    'Turn text into International Morse code and back, then listen to it as tones at a speed and pitch you choose.',
  intro:
    'Type a message and its Morse code appears as you go, with a space between letters and a slash between words. Switch the direction to read Morse back into text: dots and dashes typed with middle dots, bullets or long dashes are understood too.\n\nPress Play to hear the code as a tone, timed by the standard rules, from a slow 5 words per minute for learning up to 40 for practice at speed. The sound is generated in your browser, so it works with no connection.',
  keywords: [
    'morse',
    'morse decoder',
    'morse encoder',
    'dots and dashes',
    'sos',
    'telegraph',
    'cw',
    'ham radio',
    'morse audio',
    'learn morse',
  ],
  related: ['text/rot13', 'code/text-to-binary', 'text/case-converter', 'code/base64'],
  howItWorks: [
    'Letters A to Z, digits 0 to 9 and the punctuation marks of International Morse code (ITU-R M.1677) are translated, along with the widely used extra codes for ! & ; _ and $. Accented letters are sent as their plain letter, and anything else with no code is left out and listed under the result.',
    'Reading Morse, letters are split at spaces and words at a slash, a vertical bar or two or more spaces. A code that matches no character is shown as � and listed.',
    'Playback follows the standard timing: a dash lasts three dots, with gaps of one dot inside a letter, three between letters and seven between words. Speed is measured with the word PARIS, so at 20 words per minute a dot lasts 60 milliseconds.',
    'The tone is a sine wave made with the Web Audio API, faded in and out over a few milliseconds so each beep starts and ends without a click.',
  ],
  faq: [
    {
      q: 'Why are some of my characters missing from the Morse code?',
      a: 'International Morse code has no codes for emoji, most symbols or letters of other scripts. They are left out, and a note under the result lists each one so nothing disappears silently. Accented letters such as é are sent as their plain letter.',
    },
    {
      q: 'How should I write Morse code so it can be read back?',
      a: 'Use a dot and a hyphen for each symbol, one space between letters and a slash between words, for example ".... .. / - .... . .-. .". Two or more spaces or a vertical bar also work as word breaks, and line breaks are kept.',
    },
    {
      q: 'How long a message can it play?',
      a: 'Translation takes text up to 1 MB. One press of Play schedules up to 20,000 dots and dashes, which is well over half an hour of sound at 20 words per minute; for a longer text, play it a part at a time.',
    },
    {
      q: 'Are prosigns such as SK or AR supported?',
      a: 'Not as single symbols. Prosigns are run-together letters, so they come out as the separate letters they are made of.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Translate to Morse',
    intent: 'convert',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
