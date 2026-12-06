import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/url-encoder', {
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  scope: 'Encode as',
  component: 'Component',
  uri: 'Full URI',
  form: 'Form (+ for spaces)',
  scopeHelp:
    'A component escapes every reserved character; a full URI keeps : / ? # & = and the like.',
  plusAsSpace: 'Read + as a space',
  plusAsSpaceHelp: 'For query strings and form data, where + stands for a space.',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to encode, or percent-encoded text to decode',
  resultLabel: 'Result',
  encodeSample: 'Café & crème brûlée? 50% off / today only ✓',
  decodeSample: 'q=caf%C3%A9+%26+cr%C3%A8me&tag=%F0%9F%8D%B0&path=%2Fmenu%2Fdesserts',
  componentDiff: (characters: string) =>
    `Encoded as a component, so ${characters} are escaped as well. Choose Full URI to keep them, as encodeURI does.`,
  uriDiff: (characters: string) =>
    `Encoded as a full URI, so ${characters} stay as they are. Choose Component to escape them inside a query value or path segment.`,
  loneSurrogate: (position: number) =>
    `The text has half of an emoji or other paired character at position ${position}, which cannot be encoded.`,
  loneSurrogateDetail: 'Copy the text again from its source; the pair was probably split.',
  malformed: (count: number, first: string, position: number) =>
    count === 1
      ? `${first} at character ${position} is not a valid encoded sequence, so it was left as it was.`
      : `${count} sequences are not valid encodings and were left as they were. The first is ${first} at character ${position}.`,
});
