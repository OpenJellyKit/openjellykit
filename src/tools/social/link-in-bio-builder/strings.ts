import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/link-in-bio-builder', {
  name: 'Name',
  defaultName: 'Sam Rivera',
  bio: 'Short bio',
  defaultBio: 'Ceramicist and teacher in Lisbon. New pieces every first Friday.',
  links: 'Links',
  linksHelp:
    'One per line: a label, then the address. A bare address or an email works too, and gets a label of its own.',
  defaultLinks:
    'Shop the latest pieces | https://example.com/shop\nBook a pottery class | https://example.com/classes\nInstagram | https://instagram.com/example\nNewsletter | https://example.com/newsletter\nhello@example.com',
  theme: 'Theme',
  paper: 'Paper',
  midnight: 'Midnight',
  sunset: 'Sunset',
  forest: 'Forest',
  custom: 'Custom colors',
  pageColor: 'Page color',
  textColor: 'Text color',
  buttonColor: 'Button color',
  buttonTextColor: 'Button text color',
  shape: 'Button shape',
  rounded: 'Rounded',
  pill: 'Pill',
  square: 'Square',
  font: 'Typeface',
  sans: 'Sans serif',
  serif: 'Serif',
  mono: 'Monospace',

  previewLabel: (name: string) => `Preview of the link page for ${name}`,
  untitled: 'My links',
  htmlLabel: 'HTML',

  photo: 'Profile photo',
  photoIntro:
    'Optional. It is cropped to a square, made 240 px wide and stored inside the HTML file, so the page needs no other files.',
  choosePhoto: 'Choose a photo',
  photoHint: 'PNG, JPG, WebP or GIF',
  removePhoto: 'Remove photo',
  photoPixels: (width: number, height: number) => `${width} × ${height} px`,

  noAddress: (line: string) =>
    `“${line}” has no web address, email or phone number, so it was left out.`,
  badScheme: (line: string) =>
    `“${line}” uses an address type that is not allowed. Use https, mailto or tel.`,
  tooManyLinks: (max: number) => `Only the first ${max} links are used.`,
  noLinks: 'Add at least one link.',
  linkCount: (count: number) =>
    `${pluralize(count, 'link')} on the page. Save the HTML as index.html, upload it to any static host (GitHub Pages, Netlify or your own web space), then put its address in your profile.`,
});
