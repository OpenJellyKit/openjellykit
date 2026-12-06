import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fancy-text-generator',
  category: 'social',
  title: 'Fancy Text Generator',
  description:
    'See your text in 27 Unicode styles, from bold and script to circled, upside down and struck through, and copy any one.',
  intro:
    'Type a line and see it at once in 27 styles built from Unicode characters: bold, italic, script, gothic, outline, typewriter, circled, squared, small caps, upside down, strikethrough, underline and more. Each one has its own copy button, and the result pastes as ordinary text into a bio, a caption, a username or a chat, where formatting is otherwise not allowed.\n\nThese are look-alike characters, not a font, so use them for decoration. Screen readers can stumble over them and search may not find them, so keep names, links and anything important in plain letters.',
  keywords: [
    'font generator',
    'unicode fonts',
    'instagram fonts',
    'bio fonts',
    'cool text',
    'stylish text',
    'copy and paste fonts',
    'gothic text',
    'aesthetic text',
    'fonts for twitter',
  ],
  related: [
    'social/fancy-to-plain-text',
    'social/bold-text-generator',
    'social/cursive-text-generator',
    'social/upside-down-text',
    'social/hashtag-formatter',
    'text/case-converter',
  ],
  howItWorks: [
    'Unicode includes complete alphabets of styled letters, made for writing mathematics: bold, italic, script, fraktur, double-struck, sans serif and monospace. Each letter you type is swapped for its counterpart.',
    'Circled, squared and bracketed letters, small capitals and superscripts come from other parts of Unicode. Where a style has no form for a character, such as a digit in script, that character stays as typed and the tool says so.',
    'Strikethrough, underline, slash and overline add a combining mark after every character. Upside down swaps each character for a rotated look-alike and reverses the order.',
    'Accented letters keep their accents, and emoji, punctuation and other alphabets pass through unchanged.',
  ],
  faq: [
    {
      q: 'Will the styled text work everywhere?',
      a: 'It pastes anywhere that accepts text, but how it looks depends on the fonts of the device reading it. Most current phones and computers show all 27 styles; older systems may show empty boxes for some characters.',
    },
    {
      q: 'Is this accessible to screen reader users?',
      a: 'Not well. Screen readers may read each character by its Unicode name, such as "mathematical bold capital H", or skip it entirely. Use styled text for short decorative touches, never for information people need.',
    },
    {
      q: 'Why do some letters or digits stay plain?',
      a: 'Unicode does not have every form of every character: there are no script digits, no small capital X (and the newer small capital Q is missing from most fonts), and no squared small letters, so squared text uses capitals. The tool lists the characters a style left as typed.',
    },
    {
      q: 'How do I turn fancy text back into normal letters?',
      a: 'Paste it into the fancy to plain text converter, which maps these characters back to ordinary letters and digits.',
    },
    {
      q: 'How much text can I style?',
      a: 'Up to 10 KB at once, which is several long captions. Social posts are much shorter, and every style is redrawn as you type.',
    },
  ],
  limits: { maxTextBytes: 10 * 1024 },
});
