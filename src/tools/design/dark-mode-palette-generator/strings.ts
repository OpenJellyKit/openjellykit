import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/dark-mode-palette-generator', {
  palette: 'Light palette',
  palettePlaceholder: 'background: #ffffff\ntext: #1f2328\nprimary: #0b7c78',
  paletteHelp: 'One token a line, as name: color. CSS custom properties paste as they are.',
  sample:
    'background: #ffffff\nsurface: #f3f5f7\nborder: #d0d7de\ntext: #1f2328\nmuted: #59636e\nprimary: #0b7c78\nlink: #0a58ca\nsuccess: #2e7d32\ndanger: #c62828',
  backgroundToken: 'Background token',
  backgroundTokenHelp: 'The token that is the page color. Leave empty to use the lightest color.',
  darkBackground: 'Dark background',
  chroma: 'Saturation kept',
  chromaHelp:
    'Saturated colors glare on a dark page. Lower this to calm them; contrast is matched either way.',
  empty: 'Enter at least one token, such as background: #ffffff.',
  noSeparator: (line: number) =>
    `Line ${line} has no name. Write each token as name: color, for example text: #1f2328.`,
  badName: (line: number, name: string) =>
    `“${name}” on line ${line} is not a token name this tool can export. Use letters, digits, hyphens and underscores, starting with a letter.`,
  noColor: (line: number, name: string) => `Line ${line} names “${name}” but gives no color.`,
  duplicate: (name: string) => `“${name}” appears twice. Give each token its own name.`,
  tooMany: (count: number, max: number) =>
    `That is ${count} tokens. This tool converts up to ${max} at a time.`,
  inToken: (line: number, name: string, message: string) => `Line ${line} (${name}): ${message}`,
  noBackground: (name: string) =>
    `There is no token named “${name}”. Name the token that is your page color, or leave the field empty to use the lightest color.`,
  darkNotDarker: 'The dark background must be darker than the light page color.',
  lightTheme: 'Light',
  darkTheme: 'Dark',
  themeLabel: (theme: string) => `${theme} theme`,
  ratio: (ratio: string) => `${ratio} : 1`,
  pageColor: 'page',
  cssMedia: 'CSS, system setting',
  cssAttribute: 'CSS, data-theme',
  json: 'JSON tokens',
  capped: (names: readonly string[]) =>
    `Not reachable at full strength on this dark background: ${names.join(', ')}. They are as far from it as their hue allows.`,
  translucent:
    'Translucent tokens are measured as painted on the light page, and exported as solid colors.',
  how: 'Each token keeps its hue and its contrast with the page: a color that was darker than the light page becomes lighter than the dark one, by the same ratio.',
  parserLoadFailed: 'The extended color parser could not be loaded.',
  parserLoadFailedDetail: 'Check your connection, then try again.',
});
