import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'plist-viewer',
  category: 'files',
  title: 'Plist Viewer and Converter',
  description:
    'Open a binary or XML property list (.plist) from macOS or iOS and read it as tidy XML or as JSON, with its keys, types and nesting.',
  intro:
    'Property lists hold the settings of macOS and iOS apps: Info.plist files, preferences, launch agents, keyed archives. Many are stored in the compact binary format, which a text editor shows as gibberish. Drop the file here, binary or XML, and read it as an indented XML property list or as JSON.\n\nThe details list the format, the type at the top level, how many values it holds and how deep it nests. Dates are shown in UTC, binary data as Base64, and the UID references of keyed archives as CF$UID entries, the way Apple tools print them. The file is read on this device and is never uploaded.',
  keywords: [
    'binary plist',
    'bplist',
    'info.plist',
    'property list',
    'plist to xml',
    'plist to json',
    'macos preferences',
    'ios app settings',
    'nskeyedarchiver',
    'plutil',
  ],
  related: ['files/file-inspector', 'files/hex-viewer', 'code/json-formatter', 'files/zip-browser'],
  howItWorks: [
    'A file that starts with the bytes "bplist00" is read as a binary property list: the trailer at its end locates the table of objects, and every object is decoded from its type marker.',
    'Anything else is read as XML, checked for well-formedness, and each element (dict, array, string, integer, real, date, data, true and false) is turned into a value.',
    'The values are then written out again as an XML property list with tab indentation, or as JSON with two-space indentation.',
    'Shared objects, loops and impossible offsets in a damaged or hostile binary file are detected, and output is capped at a million values so a small file cannot freeze the page.',
  ],
  faq: [
    {
      q: 'Why does my .plist look like gibberish in a text editor?',
      a: 'It is a binary property list, the compact format macOS and iOS use for most settings files. This tool decodes it and shows the same data as readable XML or JSON.',
    },
    {
      q: 'Is anything lost when a plist is shown as JSON?',
      a: 'JSON has no dates or binary data, so dates become ISO 8601 strings and data becomes Base64 text. Integers are written in full, even beyond what JavaScript can hold exactly, and a note says so when that happens.',
    },
    {
      q: 'Can it read old-style text plists with braces and semicolons?',
      a: 'No. Only binary (bplist00) and XML property lists are read. The older OpenStep text format is recognised and reported rather than misread.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Files up to 10 MB. The output is limited to a million values and 16 million characters, which keeps a small file with many shared objects from expanding without end.',
    },
    {
      q: 'Is the file uploaded?',
      a: 'No. It is read and converted in your browser, on this device. Nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['application/x-plist'],
    minFiles: 1,
    maxFiles: 1,
    action: 'View property list',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['application/x-plist'],
  },
  limits: { maxInputBytes: 10 * 1024 * 1024, maxTextBytes: 10 * 1024 * 1024 },
});
