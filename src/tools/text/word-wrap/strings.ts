import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/word-wrap', {
  mode: 'Mode',
  wrap: 'Wrap',
  unwrap: 'Unwrap',
  width: 'Line width',
  columns: 'columns',
  breakLongWords: 'Break words longer than a line',
  keepIndent: 'Indent wrapped lines like the first',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste the text to wrap, or hard-wrapped text to join back up',
  outputLabel: 'Result',
  sample:
    'Hard wrapping puts real line breaks into a text so that no line runs past a chosen width. It is what plain-text email, commit messages and README files expect, and it keeps a paragraph readable in a terminal or a code review.\n\n    An indented paragraph keeps its indentation on every line it wraps onto, which is handy for quoted passages and notes inside lists.\n\nA very long address such as https://example.com/a/really/long/path/that/goes/on/and/on stays whole unless you choose to break long words.\n',
  wrapped: (changed: number, longest: number) =>
    changed === 0
      ? `Every line already fits. The longest is ${pluralize(longest, 'column')}.`
      : `Wrapped ${pluralize(changed, 'line')}. The longest line is now ${pluralize(longest, 'column')}.`,
  overflow: (count: number, width: number) =>
    `${pluralize(count, 'line')} still run past ${width} columns because a single word is longer than that. Turn on breaking long words to split them.`,
  unwrapped: (joined: number) =>
    joined === 0
      ? 'There were no wrapped lines to join.'
      : `Joined ${pluralize(joined, 'line break')} inside paragraphs.`,
  badWidth: 'Choose a line width from 1 to 1,000 columns.',
});
