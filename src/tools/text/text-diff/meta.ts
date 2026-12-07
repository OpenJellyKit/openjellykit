import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-diff',
  category: 'text',
  title: 'Text Diff',
  description:
    'Compare two versions of a text and see exactly what was added, removed or changed, line by line, word by word or character by character.',
  intro:
    'Paste an original and a revised version to see every difference highlighted: additions in one colour, deletions struck through in another. Compare by line for code and config files, by word for prose, or by character when you are hunting a single stray symbol.\n\nYou can ignore case or whitespace changes to focus on what matters, and copy the result as a standard unified diff.',
  keywords: [
    'diff',
    'compare text',
    'difference',
    'text compare',
    'changes',
    'redline',
    'unified diff',
    'patch',
    'compare files',
    'track changes',
  ],
  related: [
    'pdf/compare-pdfs',
    'code/diff-checker',
    'text/word-counter',
    'code/json-formatter',
    'text/case-converter',
    'code/regex-tester',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both texts are split into lines, words or characters, depending on the comparison level you choose. Words are found with the browser’s language-aware segmenter, and a character is what you see: an emoji, a flag or an accented letter is one character.',
    'A longest-common-subsequence algorithm finds the smallest set of insertions and deletions that turns the original into the changed version.',
    'Unchanged text is shown plainly, with insertions and deletions marked inline. Line comparisons also produce a unified diff you can save as a patch.',
    'The comparison runs in a Web Worker, so the page stays responsive while it works. A search for differences that has not finished after five seconds is stopped and reported.',
  ],
  faq: [
    {
      q: 'Which comparison level should I use?',
      a: 'Lines for code, logs and data files. Words for articles, contracts and emails. Characters for short strings such as ids, keys or a single sentence.',
    },
    {
      q: 'Can I compare JSON or other structured data?',
      a: 'Yes, but format both sides the same way first, ideally with sorted keys, so that the comparison shows real changes rather than layout differences.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each text can be up to 1 MB; more than that is turned away with a message. There is also a time limit. The work grows with the number of differences more than with the length: files with tens of thousands of lines and scattered edits compare almost at once, while two long texts that share most of their lines, words or characters in a different order can exceed the five seconds allowed. You are then asked to compare by a coarser level or in shorter sections.',
    },
    {
      q: 'Why does it say only spacing or punctuation differs?',
      a: 'At word level the summary counts words. When every word is the same but a space, a line break, a comma or a symbol changed, no word was added or removed, so the summary says so and the changes are still highlighted. Turn on "Ignore whitespace changes" to leave spacing out of the comparison.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Compare',
    intent: 'inspect',
    relevance: 60,
    text: ['twoBlocks'],
  },
  // Per text. Comparing is quadratic in the worst case, so the ceiling is low.
  limits: { maxTextBytes: 1024 * 1024 },
});
