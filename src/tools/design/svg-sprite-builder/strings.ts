import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/svg-sprite-builder', {
  prefix: 'ID prefix',
  prefixHelp: 'Put in front of every symbol ID, so icon IDs cannot clash with others on the page.',
  optimize: 'Optimize each icon',
  optimizeHelp: 'Removes editor metadata and shortens paths with svgo before combining.',
  currentColor: 'Recolor with currentColor',
  currentColorHelp:
    'Fill and stroke colors follow the CSS color of the element that uses the icon. Gradients and none are kept.',
  usage: 'Snippets refer to',
  inline: 'Sprite in the page',
  external: 'Sprite file',
  spriteFile: 'Sprite file name',
  dropTitle: 'Drop SVG icons here',
  dropHint: 'or choose files. Each file becomes one symbol, named after the file.',
  sample: 'Try sample icons',
  clear: 'Clear',
  building: 'Building the sprite…',
  iconsTitle: 'Icons',
  spriteTitle: 'Sprite',
  spriteLabel: 'Sprite markup',
  download: 'Download',
  copySprite: 'Sprite',
  copySnippet: (id: string) => `Snippet for ${id}`,
  previewOf: (id: string) => `Preview of ${id}`,
  emptyTitle: 'No icons yet',
  emptyText: 'Add SVG files to combine them into one sprite of symbols.',
  summary: (icons: number, bytes: string) => `${pluralize(icons, 'icon')} in one sprite, ${bytes}`,
  notesTitle: (count: number) => `${pluralize(count, 'note')} about the files`,
  notSvg: (name: string) => `${name} was left out: it is not an SVG file.`,
  noSize: (name: string) =>
    `${name} has no viewBox, width or height, so it was given a 300 × 150 viewBox.`,
  unreadable: (name: string, line: number, column: number, reason: string) =>
    `${name} was left out: its markup is broken at line ${line}, column ${column} (${reason}).`,
  tooComplex: (name: string) => `${name} was left out: it is nested too deeply to process.`,
  noIcons: 'None of the files could be used. Each must be an SVG file.',
  renamed: (name: string, id: string) =>
    `${name} was given the ID ${id}, because its name was taken.`,
});
