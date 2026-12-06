import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/font-pairing', {
  heading: 'Heading font',
  body: 'Body font',
  headingCustom: 'Heading font names',
  bodyCustom: 'Body font names',
  customHelp:
    'A font installed on your device, or a list separated by commas, such as Inter, Arial, sans-serif.',
  weight: 'Heading weight',
  regular: 'Regular',
  semibold: 'Semibold',
  bold: 'Bold',
  layout: 'Sample layout',
  article: 'Article',
  landing: 'Landing page',
  card: 'Cards',

  system: 'System UI (sans-serif)',
  helvetica: 'Helvetica / Arial (sans-serif)',
  verdana: 'Verdana (sans-serif)',
  trebuchet: 'Trebuchet MS (sans-serif)',
  gill: 'Gill Sans / Calibri (sans-serif)',
  rounded: 'Rounded system (sans-serif)',
  georgia: 'Georgia (serif)',
  times: 'Times New Roman (serif)',
  palatino: 'Palatino (serif)',
  baskerville: 'Baskerville (serif)',
  uiSerif: 'System serif',
  mono: 'System monospace',
  custom: 'Another font on this device…',

  emptyFont: 'Enter the name of a font installed on your device.',
  tooManyFonts: (max: number) => `A font list can name up to ${max} fonts.`,
  badFontName: (name: string) =>
    `“${name}” is not a font name this tool can use. Use letters, digits, spaces and hyphens, and separate fonts with commas.`,

  adviceSame:
    'One family for both. This is always safe: give headings contrast through weight and size instead.',
  adviceContrast:
    'A serif with a sans-serif is the classic pairing: the two are different enough to read as a deliberate choice.',
  adviceSimilar:
    'Two families of the same kind. This works when they clearly differ in width or weight; if they look almost alike, use one family for both.',
  adviceMonoBody:
    'Monospace body text is tiring to read at length. Keep it for code, figures and short labels.',
  adviceMonoHeading:
    'Monospace headings give a technical feel. Keep them short, as they take a lot of width.',
  adviceUnknown:
    'This tool cannot tell what kind of font a custom name is. Judge the pairing from the preview.',

  rendersAs: (role: string, family: string) => `${role}: shown in ${family}.`,
  notInstalled: (role: string, generic: string) =>
    `${role}: none of the named fonts is installed on this device, so the preview uses the browser’s ${generic} font.`,
  headingRole: 'Heading',
  bodyRole: 'Body',
  installNote:
    'Fonts show only if they are installed on the device viewing the page. The stacks end in a generic family so text always renders.',

  previewLabel: 'Preview of the font pairing',
  articleKicker: 'Field notes',
  articleTitle: 'The quiet craft of setting type',
  articleMeta: 'A six minute read',
  articleLead:
    'Good typography goes unnoticed. The reader simply finds the text easy to follow, and the page feels calm and well made.',
  articleBody:
    'Most of a page is body text, so choose the body font first and make it comfortable at length. The heading font then only has to stand apart from it, not compete with it.',
  articleSubhead: 'Contrast without conflict',
  articleBody2:
    'A pairing works when each font has a clear job. Headings announce; body text explains. Give them different voices and the same sense of proportion.',
  landingTitle: 'Plan your week in five minutes',
  landingLead:
    'A calm planner that turns a long list into a short day. No account, no setup, nothing to learn.',
  landingCta: 'Start planning',
  feature1: 'Focus',
  feature1Body: 'Pick three things that matter today and hide the rest.',
  feature2: 'Rhythm',
  feature2Body: 'Repeat what works each week without retyping it.',
  feature3: 'Review',
  feature3Body: 'See what you finished, and what can wait.',
  card1Title: 'Linen notebook',
  card1Body: 'Lay-flat binding, 160 dotted pages and a cover that softens with use.',
  card1Meta: 'A5 · Sand',
  card2Title: 'Brass pen',
  card2Body: 'A weighty pen that takes standard refills and lasts for years.',
  card2Meta: 'Fine nib · Black ink',
  cssLabel: 'CSS',
});
