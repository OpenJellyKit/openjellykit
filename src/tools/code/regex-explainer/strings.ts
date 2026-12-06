import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/regex-explainer', {
  // Input
  patternLabel: 'Regular expression',
  patternPlaceholder: 'Paste a pattern, with or without /slashes/flags',
  patternHelp: 'JavaScript syntax. Written as /pattern/flags, the flags are read from it.',
  flagsLabel: 'Flags',
  flagsHelp: 'Any of d, g, i, m, s, u, v and y.',
  inputTitle: 'Pattern',
  loadSample: 'Load an example',
  clear: 'Clear',
  samplePattern: String.raw`^(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>\d{2})(?:T\d{2}:\d{2})?$`,

  // Result panes
  explanationTitle: 'Explanation',
  diagramTitle: 'Railroad diagram',
  emptyTitle: 'Nothing to explain yet',
  emptyText: 'Type or paste a regular expression to see what each part of it means.',
  working: 'Reading the pattern…',
  tokensTitle: 'Token by token',
  flagsTitle: 'Flags',
  statParts: 'Parts',
  statGroups: 'Capturing groups',
  statFlags: 'Flags',
  noFlagsValue: 'None',
  summary: (parts: number, groups: number) =>
    groups === 0
      ? `Explained ${pluralize(parts, 'part')}, with no capturing groups.`
      : `Explained ${pluralize(parts, 'part')}, with ${pluralize(groups, 'capturing group')}.`,
  diagramAlt:
    'Railroad diagram of the pattern. Every path from left to right is a way to match. The token list describes the same structure in words.',
  diagramHelp:
    'Read it from left to right. Branches are alternatives, a line that loops back repeats, and a line that jumps over a box makes it optional.',
  diagramTooLarge: (nodes: number, limit: number) =>
    `The diagram is left out because this pattern has ${nodes} parts to draw, more than the ${limit} this tool draws. The token list still explains all of it.`,
  diagramTooDeep: (depth: number, limit: number) =>
    `The diagram is left out because this pattern nests ${depth} levels deep, more than the ${limit} this tool draws. The token list still explains all of it.`,

  // Errors
  cannotExplain:
    'This browser accepts the pattern, but this tool cannot take it apart to explain it.',
  cannotExplainDetail:
    'It may use syntax newer than this tool understands, such as a group name with emoji in it.',
  setNotation:
    'This tool does not explain the set notation of the v flag (nested brackets, && or -- inside brackets, or \\q{…}).',
  setNotationDetail:
    'A v-flag pattern without that notation is explained as if it had the u flag, which reads the same.',

  // Flags
  flagD: 'd (indices): each match also reports where it and each group start and end.',
  flagG: 'g (global): finds every match in the text, not only the first.',
  flagI: 'i (ignore case): upper and lower case letters match each other.',
  flagM:
    'm (multiline): ^ and $ match at the start and end of every line, not only of the whole text.',
  flagS: 's (dot all): the dot also matches line breaks.',
  flagU:
    'u (unicode): reads the pattern as Unicode code points, allows \\p{…} property escapes and makes unnecessary escapes an error.',
  flagV:
    'v (unicode sets): everything u does, plus set operations and string properties inside brackets.',
  flagY: 'y (sticky): matches only exactly where the previous match ended.',
  noFlags:
    'No flags: only the first match, case sensitive, and the dot does not match line breaks.',

  // Literals
  literalText: (text: string, ignoreCase: boolean) =>
    ignoreCase
      ? `The text “${text}”, in any mix of upper and lower case.`
      : `The text “${text}”, exactly.`,
  literalChar: (char: string, ignoreCase: boolean) =>
    ignoreCase ? `The letter “${char}”, upper or lower case.` : `The character “${char}”.`,
  escapedChar: (char: string) =>
    `The character “${char}” itself. The backslash stops it having its special meaning.`,
  identityEscape: (char: string) =>
    `The character “${char}”. The backslash in front of it changes nothing here.`,
  invisibleChar: (hex: string) => `The character U+${hex}, which has no visible form.`,
  spaceChar: 'A space.',
  codePointEscape: (char: string, hex: string) =>
    `The character “${char}” (U+${hex}), written as a code.`,
  invisibleCodePointEscape: (hex: string) => `The character U+${hex}, written as a code.`,
  controlEscape: (letter: string, hex: string) =>
    `The control character Ctrl+${letter} (U+${hex}).`,
  octalEscape: (hex: string) =>
    `The character U+${hex}, written as an old-style octal code (allowed only without the u or v flag).`,
  digitEscape: (digit: string) =>
    `The digit “${digit}”. Without the u or v flag, a backslash before 8 or 9 is ignored.`,
  nullChar: 'The null character (U+0000).',
  surrogateHalf: (hex: string) =>
    `Half of a character outside the Basic Multilingual Plane (the UTF-16 code unit U+${hex}). Without the u or v flag such characters are read as two halves.`,

  // Character escapes
  anyChar: 'Any single character except a line break.',
  anyCharDotAll: 'Any single character, line breaks included.',
  digit: 'A digit, 0 to 9.',
  notDigit: 'Any character that is not a digit 0 to 9.',
  word: 'A word character: a letter A to Z or a to z, a digit 0 to 9, or an underscore.',
  notWord: 'Any character that is not a letter A to Z or a to z, a digit or an underscore.',
  space: 'A whitespace character: a space, tab, line break or other Unicode space.',
  notSpace: 'Any character that is not whitespace.',
  newline: 'A line feed (U+000A), the usual line break.',
  carriageReturn: 'A carriage return (U+000D).',
  tab: 'A tab (U+0009).',
  verticalTab: 'A vertical tab (U+000B).',
  formFeed: 'A form feed (U+000C).',
  backspace:
    'A backspace character (U+0008). Inside brackets, \\b means this, not a word boundary.',

  // Sets
  set: (count: number) => `One character from this set of ${pluralize(count, 'item')}:`,
  negatedSet: (count: number) =>
    `One character that is not in this set of ${pluralize(count, 'item')}:`,
  emptySet: 'Nothing: an empty set never matches.',
  anyIncludingBreaks: 'Any single character at all, line breaks included.',
  range: (from: string, to: string) => `Any character from “${from}” to “${to}”.`,
  rangeCodes: (from: string, to: string) => `Any character from U+${from} to U+${to}.`,
  propertyCategory: (category: string, negative: boolean) =>
    negative
      ? `Any character that is not in the Unicode category “${category}”.`
      : `Any character in the Unicode category “${category}”.`,
  propertyScript: (script: string, negative: boolean) =>
    negative
      ? `Any character that is not in the ${script} script.`
      : `Any character in the ${script} script.`,
  propertyScriptExtensions: (script: string, negative: boolean) =>
    negative
      ? `Any character that is not used in the ${script} script.`
      : `Any character used in the ${script} script, including characters it shares with other scripts.`,
  propertyBinary: (name: string, negative: boolean) =>
    negative
      ? `Any character without the Unicode property ${name}.`
      : `Any character with the Unicode property ${name}.`,
  propertyValue: (name: string, value: string, negative: boolean) =>
    negative
      ? `Any character whose Unicode property ${name} is not ${value}.`
      : `Any character whose Unicode property ${name} is ${value}.`,

  // Structure
  choice: (count: number) => `Either one of these ${count} alternatives:`,
  alternative: (index: number) => `Alternative ${index}:`,
  emptyAlternative: (index: number) =>
    `Alternative ${index}: nothing. An empty alternative always matches.`,
  group: (number: number) => `Capturing group ${number}. Remembers the text it matches:`,
  namedGroup: (number: number, name: string) =>
    `Capturing group ${number}, named “${name}”. Remembers the text it matches:`,
  nonCapturingGroup: 'A group that does not capture. It only holds its contents together:',
  emptyGroupContent: 'Nothing. The group matches an empty string.',
  backreference: (number: number) => `The same text that capturing group ${number} matched.`,
  namedBackreference: (name: string) => `The same text that the group named “${name}” matched.`,

  // Quantifiers
  zeroOrMore: (greedy: boolean) =>
    greedy
      ? 'Zero or more times, as many as possible:'
      : 'Zero or more times, as few as possible (lazy):',
  oneOrMore: (greedy: boolean) =>
    greedy
      ? 'One or more times, as many as possible:'
      : 'One or more times, as few as possible (lazy):',
  optional: (greedy: boolean) =>
    greedy
      ? 'Optional: once or not at all, preferring once:'
      : 'Optional: once or not at all, preferring not at all (lazy):',
  exactly: (count: number) => (count === 1 ? 'Exactly once:' : `Exactly ${count} times:`),
  atLeast: (min: number, greedy: boolean) =>
    greedy
      ? `${min} or more times, as many as possible:`
      : `${min} or more times, as few as possible (lazy):`,
  between: (min: number, max: number, greedy: boolean) =>
    greedy
      ? `Between ${min} and ${max} times, as many as possible:`
      : `Between ${min} and ${max} times, as few as possible (lazy):`,

  // Assertions
  textStart: 'The start of the text. Matches a position, not a character.',
  lineStart: 'The start of a line (the m flag is on). Matches a position, not a character.',
  textEnd: 'The end of the text. Matches a position, not a character.',
  lineEnd: 'The end of a line (the m flag is on). Matches a position, not a character.',
  wordBoundary:
    'A word boundary: a position with a word character on one side and a non-word character or the edge of the text on the other.',
  notWordBoundary: 'A position that is not a word boundary.',
  lookahead: 'Only if followed by this, which is checked but not consumed:',
  negativeLookahead: 'Only if not followed by this:',
  lookbehind: 'Only if preceded by this, which is checked but not consumed:',
  negativeLookbehind: 'Only if not preceded by this:',
  emptyLookaround: 'Nothing, which is always there.',

  unknownPart: (kind: string) => `A part of the pattern this tool cannot describe (${kind}).`,

  // Diagram labels
  boxAnyChar: 'any character',
  boxStart: 'start of text',
  boxEnd: 'end of text',
  boxLineStart: 'start of line',
  boxLineEnd: 'end of line',
  boxWordBoundary: 'word boundary',
  boxNotWordBoundary: 'not a word boundary',
  boxBackreference: (target: string) => `same as group ${target}`,
  boxNothing: 'nothing',
  frameGroup: (number: number) => `group ${number}`,
  frameNamedGroup: (number: number, name: string) => `group ${number} “${name}”`,
  frameLookahead: 'followed by',
  frameNegativeLookahead: 'not followed by',
  frameLookbehind: 'preceded by',
  frameNegativeLookbehind: 'not preceded by',
  loopTimes: (min: number, max: number | null, greedy: boolean) => {
    const range =
      max === null ? `${min}+ times` : min === max ? `${min} times` : `${min} to ${max} times`;
    return greedy ? range : `${range}, lazy`;
  },
});
