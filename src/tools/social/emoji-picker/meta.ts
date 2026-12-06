import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'emoji-picker',
  category: 'social',
  title: 'Emoji Picker with Codes and Skin Tones',
  description:
    'Find any emoji by name, word or code point, pick a skin tone and copy it, or copy its code points, HTML, CSS and JavaScript escapes.',
  intro:
    'Browse every emoji in the current Emoji 17.0 list by group, or search by a word in its name, a plural, the start of a word or a code point. Choose a skin tone once and every emoji that takes one follows it, including couples and people holding hands, who each get the same tone.\n\nChoose an emoji to copy it, or to copy what code needs: its code points, an HTML reference, a CSS escape, a JavaScript escape, JSON and UTF-8 bytes, with its name and the Emoji version it arrived in. Emoji that this device cannot draw are found by drawing each one and checking the result, and are marked so, or hidden if you prefer. Add several to a text box to copy them together.',
  keywords: [
    'emoji keyboard',
    'copy and paste emoji',
    'emoji search',
    'emoji unicode',
    'emoji code point',
    'emoji html code',
    'emoji css',
    'skin tone emoji',
    'emoji list',
    'smiley',
    'emoticons',
    'symbols',
  ],
  related: [
    'code/unicode-character-inspector',
    'code/unicode-code-points',
    'code/html-entity-encoder',
    'text/emoji-remover',
    'social/fancy-text-generator',
    'social/social-character-counter',
  ],
  howItWorks: [
    'The emoji list comes from the Unicode emoji data, Emoji 17.0, and loads once when you start using the picker: about 30 KB, after which everything happens on this page.',
    'Search compares each word you type with the words of every emoji name, ignoring case and accents, so "cats", "grin" and "berries" all find their emoji. Every word must match. A code point such as 1F600, or emoji pasted in, finds that emoji.',
    'A skin tone adds one of the five tone modifiers after each person or hand in the emoji, the form the Unicode standard recommends, so it shows as one picture rather than two.',
    'To tell which emoji this device can show, each one is drawn on a hidden canvas in two colours: a colour emoji font ignores the colour, while a placeholder box follows it. A sequence that falls apart into several pictures is caught by its width.',
  ],
  faq: [
    {
      q: 'Why does an emoji show as a box or as two pictures?',
      a: 'The device has no picture for it yet, usually because the emoji is newer than its system. Those emoji are marked here. Copying one still copies the right characters, and it shows normally on a device that knows it.',
    },
    {
      q: 'Does it give chat shortcodes like the ones I type between colons?',
      a: 'No. Each app keeps its own list of shortcodes and they disagree, so this tool does not claim any. It shows the name slug from the emoji data, which is a plain identifier made from the name.',
    },
    {
      q: 'Can I give two people different skin tones?',
      a: 'Not here. The tone you choose goes on every person in the emoji, which is a combination every emoji font has. Mixed tones exist for some couples and handshakes, but fewer devices show them.',
    },
    {
      q: 'Does it remember the emoji I used?',
      a: 'No. Nothing is stored: the text box and your choices are gone when you leave the page. The picker sends nothing anywhere either.',
    },
    {
      q: 'Which escape should I use in code?',
      a: 'In HTML, the numeric references work in any page. In CSS, use the escape inside a content string. In JavaScript, the \\u{…} form needs ES2015 or later; the JSON form, with surrogate pairs, works in JSON and in any version.',
    },
  ],
  limits: { maxTextBytes: 64 * 1024 },
});
