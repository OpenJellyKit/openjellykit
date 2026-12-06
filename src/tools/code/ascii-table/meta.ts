import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ascii-table',
  category: 'code',
  title: 'ASCII Table',
  description:
    'A searchable chart of all 128 ASCII codes in decimal, hex, octal and binary, with the name of every character and control code.',
  intro:
    'Every ASCII code from 0 to 127 in one table: decimal, hexadecimal, octal and 8-bit binary side by side, with the character itself and its name. The 33 control codes are listed with their abbreviation, their caret notation such as ^C, and the backslash escape where one exists, such as \\n for line feed.\n\nSearch however you think of a character. Type it, type its code in any base (65, 0x41, 101, 01000001), its abbreviation (LF, ESC), a notation (^C, \\t) or part of its name (“bracket”, “tab”).',
  keywords: [
    'ascii chart',
    'ascii codes',
    'character codes',
    'control characters',
    'ascii hex',
    'ascii binary',
    'ascii decimal',
    'char code lookup',
    'printable characters',
  ],
  related: [
    'code/text-to-ascii-codes',
    'code/text-to-hex',
    'code/unicode-code-points',
    'code/unicode-character-inspector',
    'code/text-to-binary',
  ],
  howItWorks: [
    'The table covers the 7-bit ASCII standard: codes 0 to 31 and 127 are control codes, 32 to 126 are the 95 printable characters.',
    'A single typed character finds itself; a number is tried as decimal, as two-digit hex, as three-digit octal and as 7- or 8-digit binary, so 41 finds both ) and A.',
    'Longer text is matched against abbreviations, caret and backslash notations, and the names of the characters.',
  ],
  faq: [
    {
      q: 'Why are é, € and emoji not in the table?',
      a: 'They are not ASCII. ASCII stops at 127; everything beyond is Unicode, which keeps ASCII as its first 128 code points. The Unicode code point converter shows the number of any character.',
    },
    {
      q: 'What do caret notations like ^C mean?',
      a: 'They show how a control code is typed on a terminal: hold Ctrl and press the key. Ctrl+C sends code 3 (end of text), and Ctrl+[ sends 27 (escape). Delete (127) is written ^?.',
    },
    {
      q: 'Is “extended ASCII” (codes 128 to 255) included?',
      a: 'No. There is no single extended ASCII: codes above 127 mean different things in Latin-1, Windows-1252 and old DOS code pages, so a table of them would be wrong for most people.',
    },
  ],
});
