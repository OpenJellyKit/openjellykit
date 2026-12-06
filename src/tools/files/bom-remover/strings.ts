import { defineStrings } from '@/lib/strings';

const ENCODING_NAMES = {
  'utf-8': 'UTF-8',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
  'utf-32le': 'UTF-32 LE',
  'utf-32be': 'UTF-32 BE',
} as const;

type EncodingId = keyof typeof ENCODING_NAMES;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/bom-remover', {
  mode: 'Byte order mark',
  remove: 'Remove',
  add: 'Add UTF-8 mark',
  action: 'Apply to files',
  dropTitle: 'Drop text files here',
  reading: 'Reading',
  hasMark: (encoding: EncodingId) => `${ENCODING_NAMES[encoding]} mark`,
  noMark: 'No mark',
  nothingToRemove: (name: string) =>
    `${name} has no byte order mark, so there is nothing to remove.`,
  alreadyMarked: (name: string) => `${name} already starts with a UTF-8 byte order mark.`,
  otherEncoding: (name: string, encoding: EncodingId) =>
    `${name} is ${ENCODING_NAMES[encoding]} text. A UTF-8 mark in front of it would make it unreadable.`,
  notUtf8: (name: string) =>
    `${name} is not valid UTF-8 text, so a UTF-8 mark would mislabel it. Convert it to UTF-8 first.`,
});
