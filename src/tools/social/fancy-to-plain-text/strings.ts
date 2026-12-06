import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/fancy-to-plain-text', {
  stripMarks: 'Remove strike and underline marks',
  unflip: 'Text is upside down',
  unflipHelp:
    'Rotates the text back. Leave it off for normal text, or letters such as b and q swap.',
  normalizeAll: 'Also simplify symbols',
  normalizeAllHelp:
    'Turns ligatures, fractions and similar symbols into plain characters too (NFKC).',
  inputLabel: 'Styled text',
  inputPlaceholder: 'Paste text written in fancy Unicode letters',
  outputLabel: 'Plain text',
  sample:
    '\u{1D5E1}\u{1D5F2}\u{1D604} \u{1D5F0}\u{1D5FC}\u{1D5F9}\u{1D5F9}\u{1D5F2}\u{1D5F0}\u{1D601}\u{1D5F6}\u{1D5FC}\u{1D5FB} \u{1D4DB}\u{1D4F2}\u{1D4FF}\u{1D4EE} ⓝⓞⓦ ʙᴇʟᴏᴡ \u{1D7EF}\u{1D7EC}% \u{1D5FC}\u{1D5F3}\u{1D5F3}\nF̶u̶l̶l̶ ̶p̶r̶i̶c̶e̶ Ｓａｌｅ！',
  converted: (count: number) =>
    count === 1 ? '1 character converted.' : `${count} characters converted.`,
  nothingConverted: 'No styled characters found. The text is unchanged.',
});
