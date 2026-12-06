import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/ascii-table', {
  search: 'Search',
  searchPlaceholder: 'A, 65, 0x41, 101, LF, \\n, ^C or “tab”',
  searchHint: 'Type a character, a number in any base, a control code or part of a name.',
  table: 'ASCII table',
  dec: 'Dec',
  hex: 'Hex',
  oct: 'Oct',
  bin: 'Binary',
  char: 'Char',
  name: 'Name',
  space: '(space)',
  // 33 control characters, codes 0 to 31 then 127, separated by |.
  controlNames:
    'Null|Start of heading|Start of text|End of text|End of transmission|Enquiry|Acknowledge|Bell|Backspace|Horizontal tab|Line feed (new line)|Vertical tab|Form feed|Carriage return|Shift out|Shift in|Data link escape|Device control 1 (XON)|Device control 2|Device control 3 (XOFF)|Device control 4|Negative acknowledge|Synchronous idle|End of transmission block|Cancel|End of medium|Substitute|Escape|File separator|Group separator|Record separator|Unit separator|Delete',
  // 33 printable characters that are neither letters nor digits, in code order, separated by |.
  symbolNames:
    'Space|Exclamation mark|Quotation mark|Number sign (hash)|Dollar sign|Percent sign|Ampersand|Apostrophe|Left parenthesis|Right parenthesis|Asterisk|Plus sign|Comma|Hyphen-minus|Full stop (period)|Slash (solidus)|Colon|Semicolon|Less-than sign|Equals sign|Greater-than sign|Question mark|At sign|Left square bracket|Backslash (reverse solidus)|Right square bracket|Caret (circumflex accent)|Underscore (low line)|Backtick (grave accent)|Left curly bracket|Vertical bar (pipe)|Right curly bracket|Tilde',
  capital: (letter: string) => `Capital letter ${letter}`,
  small: (letter: string) => `Small letter ${letter}`,
  digit: (digit: string) => `Digit ${digit}`,
  controlDetail: (name: string, notation: string) => `${name}, control code (${notation})`,
  all: 'All 128 ASCII codes: 33 control codes and 95 printable characters.',
  matches: (count: number, query: string) =>
    plural(count, {
      one: `1 code matches “${query}”.`,
      other: `${count} codes match “${query}”.`,
    }),
  none: (query: string) =>
    `Nothing in ASCII matches “${query}”. ASCII covers codes 0 to 127 only; accented letters and emoji are beyond it.`,
});
