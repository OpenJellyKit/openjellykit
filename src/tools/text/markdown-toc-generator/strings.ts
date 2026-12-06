import { defineStrings } from '@/lib/strings';
import { pluralize } from '@/lib/format';

export const s = defineStrings('text/markdown-toc-generator', {
  from: 'From level',
  to: 'To level',
  style: 'List style',
  dash: '- bullets',
  star: '* bullets',
  numbered: '1. numbers',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  links: 'Link to each heading',
  linksHelp: 'Anchors follow the rules GitHub uses for heading ids.',
  inputLabel: 'Markdown',
  inputPlaceholder: 'Paste a Markdown document with # headings',
  outputLabel: 'Table of contents',
  noHeadings: 'This Markdown has no headings.',
  noHeadingsHint: 'Headings start with # to ###### or are underlined with === or ---.',
  noneInRange: (from: number, to: number) => `No headings between level ${from} and level ${to}.`,
  foundElsewhere: (count: number) =>
    `The document has ${pluralize(count, 'heading')} at other levels. Widen the range to include them.`,
  levelsReversed: 'The first level must not be deeper than the last.',
  levelsReversedHint: 'Choose a "From level" that is the same as or above the "To level".',
  summary: (count: number) => `${pluralize(count, 'heading')} listed.`,
  sample:
    '# Trailmap\n\nA command-line tool for planning hikes.\n\n## Installation\n\n### From a package manager\n\n### From source\n\n## Usage\n\n### Planning a route\n\n### Exporting to GPX\n\n## Configuration\n\n### Units & measures\n\n### Usage\n\n## FAQ\n\n## Licence\n',
});
