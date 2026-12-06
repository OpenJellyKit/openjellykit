import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'line-ending-converter',
  category: 'files',
  title: 'Line Ending Converter (CRLF, LF, CR)',
  description:
    'See whether text files use Windows CRLF, Unix LF or old Mac CR line breaks, and convert a whole batch to one style.',
  intro:
    'Text files end their lines in one of three ways: CRLF on Windows, LF on macOS and Linux, and a lone CR on Macs from before 2001. Mixing them up breaks shell scripts ("bad interpreter: /bin/bash^M"), shows every line of a diff as changed, and leaves stray ^M characters in editors.\n\nDrop the files and each one is listed with the line breaks it holds, including files that mix styles. Choose the ending you want and every break is rewritten. Only the line breaks change: the encoding, a byte order mark and every other byte stay as they were.',
  keywords: [
    'crlf to lf',
    'lf to crlf',
    'dos2unix',
    'unix2dos',
    'newline',
    'carriage return',
    'windows line breaks',
    'eol',
    'control m',
  ],
  related: [
    'files/bom-remover',
    'files/text-encoding-converter',
    'files/file-compare',
    'files/hex-viewer',
    'files/batch-file-rename',
  ],
  howItWorks: [
    'Each file is scanned for line breaks: a CR followed by an LF counts as one CRLF, and any other CR or LF counts on its own.',
    'Converting replaces every break with the chosen one and copies everything between them unchanged, so UTF-8, Latin-1 and other ASCII-based encodings are safe.',
    'UTF-16 and UTF-32 files are recognised by their byte order mark and converted in two- or four-byte units. Without a mark, a file containing zero bytes is treated as binary and left alone.',
  ],
  faq: [
    {
      q: 'Which ending should I choose?',
      a: 'LF for code, scripts and anything used on macOS, Linux or the web; CRLF for files that older Windows editors or batch scripts expect. CR is only for very old Mac software.',
    },
    {
      q: 'Does it change anything else in my file?',
      a: 'No. The trailing line break, if there is one, stays; no break is added to a last line that has none; and spaces, tabs and the encoding are untouched.',
    },
    {
      q: 'What happens to a file that already uses the ending I chose?',
      a: 'It is reported as having nothing to change, so you do not download an identical copy. Files that mix styles are always converted.',
    },
    {
      q: 'How large can the files be?',
      a: 'Up to 200 MB each. Each file is read into memory in this browser to be converted, and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    action: 'Change line endings',
    intent: 'convert',
    relevance: 15,
    boostWhen: ['crlf'],
  },
  produces: { kinds: ['textual'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
