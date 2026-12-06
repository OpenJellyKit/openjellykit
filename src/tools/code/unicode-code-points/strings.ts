import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/unicode-code-points', {
  direction: 'Direction',
  encode: 'Text to code points',
  decode: 'Code points to text',
  separator: 'Separator',
  space: 'Space',
  comma: 'Comma',
  newline: 'New line',
  uppercase: 'Upper-case hex digits',
  inputLabel: 'Input',
  inputPlaceholder: 'Text, or code points such as U+0048 U+1F600',
  outputLabel: 'Result',
  sample: 'Café ☕ 👩🏽‍💻 你好',
});
