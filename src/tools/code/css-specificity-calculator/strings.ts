import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/css-specificity-calculator', {
  selectors: 'Selectors',
  selectorsHelp: 'One per line. A comma-separated list is split into its selectors.',
  placeholder: '#nav .item > a:hover',
  sample:
    '#main-nav .menu-item > a:hover\nul li.active::before\n:is(#header, .banner) h1\n:where(.card) p\nbutton:not(.primary, [disabled])\ninput[type="checkbox"]:checked + label',
  order: 'Order',
  bySpecificity: 'Highest first',
  asWritten: 'As written',
  formTitle: 'Selectors to compare',
  resultTitle: 'Specificity',
  empty: 'Enter one or more selectors.',
  tooMany: (max: number) => `Enter at most ${max} selectors at a time.`,
  winner: (selector: string, value: string) => `${selector} wins, at ${value}.`,
  single: (selector: string, value: string) => `${selector} has a specificity of ${value}.`,
  tie: (count: number, value: string) =>
    `${pluralize(count, 'selector')} tie for the highest specificity, ${value}. Among rules that tie, the one that comes last in the stylesheet wins.`,
  selectorColumn: 'Selector',
  idsColumn: 'IDs (A)',
  classesColumn: 'Classes (B)',
  typesColumn: 'Types (C)',
  valueColumn: 'Specificity',
  invalidTitle: 'Not valid selectors',
  invalidCount: (count: number) =>
    `${pluralize(count, 'line')} could not be read and ${count === 1 ? 'is' : 'are'} not compared.`,
  nestingNote:
    'The & nesting selector takes the specificity of its parent rule, which is not known here, so it is counted as 0 in these figures.',
  howToRead:
    'Compare A first, then B, then C: one ID outweighs any number of classes, and one class any number of types. Inline styles and !important sit above all selectors.',
  // Parse errors.
  unexpected: (char: string, position: number) => `Unexpected “${char}” at character ${position}.`,
  unexpectedEnd: 'The selector ends too soon.',
  emptyPart: (position: number) => `There is an empty selector at character ${position}.`,
  unclosed: (char: string) => `A “${char}” is opened and never closed.`,
  danglingCombinator: 'A combinator must sit between two selectors.',
  tooDeep: 'The selector is nested too deeply to read.',
  invalidNth: (text: string) => `“${text}” is not a valid An+B position.`,
  lineLabel: (line: number) => `Line ${line}`,
  lineProblem: (selector: string, message: string) => `${selector}: ${message}`,
  lineError: (line: number, selector: string, message: string) =>
    `Line ${line}, ${selector}: ${message}`,
});
