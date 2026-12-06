import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'regex-tester',
  category: 'code',
  title: 'Regex Tester',
  description:
    'Test a regular expression against sample text and see every match and capture group highlighted, with runaway patterns stopped safely.',
  intro:
    'Write a regular expression, paste some text, and see every match highlighted in place along with its position and capture groups. Flags are simple switches, and the pattern is checked as you type so syntax mistakes are explained immediately.\n\nPatterns run in a background thread with a time limit. An expression that backtracks out of control is stopped and reported instead of freezing the page.',
  keywords: [
    'regex',
    'regexp',
    'regular expression',
    'pattern',
    'match',
    'capture group',
    'javascript regex',
    'test regex',
    'debug regex',
  ],
  related: ['text/text-diff', 'code/json-formatter', 'text/case-converter', 'text/word-counter'],
  flags: { needsWorker: true },
  howItWorks: [
    'The pattern is compiled with the JavaScript (ECMAScript) regular expression engine built into your browser.',
    'Matching runs in a Web Worker. If it has not finished within three seconds it is terminated, which protects against catastrophic backtracking.',
    'Each match is listed with its character position and the contents of its numbered and named groups, and highlighted in the original text.',
  ],
  faq: [
    {
      q: 'Which regex flavour is this?',
      a: 'JavaScript. Most syntax carries over to other engines, but features such as possessive quantifiers, inline flags like (?i), and some lookbehind forms differ between languages.',
    },
    {
      q: 'Why does my pattern only find one match?',
      a: 'Without the global flag a JavaScript regex stops after the first match. Turn on Global to find them all.',
    },
    {
      q: 'What does "took too long" mean?',
      a: 'The engine was still searching after three seconds, usually because nested quantifiers such as (a+)+ force it to try an enormous number of combinations. Rewrite the pattern so each character can only be matched one way.',
    },
  ],
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
