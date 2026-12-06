import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/svg-viewer', {
  background: 'Background',
  checker: 'Checkerboard',
  light: 'Light',
  dark: 'Dark',
  zoom: 'Zoom',
  fit: 'Fit',
  percent: (value: string) => `${value}%`,
  code: 'SVG code',
  codeLabel: 'SVG code to preview',
  placeholder: 'Paste SVG code here, or drop an .svg file above.',
  dropTitle: 'Drop an SVG file',
  dropHint: 'Or choose one, or paste the code below.',
  loadSample: 'Load a sample SVG',
  clear: 'Clear',
  preview: 'Preview',
  details: 'Details',
  emptyTitle: 'Nothing to show yet',
  emptyText: 'Paste SVG code or drop an .svg file to see it here.',
  previewAlt: (width: string, height: string) => `The SVG drawing, ${width} by ${height} pixels`,
  empty: 'Paste some SVG code first.',
  notWellFormed: 'This is not well-formed SVG. The parser stopped at the problem shown below.',
  parseProblem: (line: number, column: number, message: string) =>
    `Line ${line}, column ${column}: ${message}`,
  notSvg: (name: string) => `The document’s root element is <${name}>, not <svg>.`,
  summary: (width: string, height: string, elements: number) =>
    `${width} × ${height}, ${pluralize(elements, 'element')}.`,
  dimensions: (width: string, height: string) => `${width} × ${height} px`,
  size: 'Drawn size',
  widthAttr: 'width',
  heightAttr: 'height',
  viewBox: 'viewBox',
  notSet: '(not set)',
  fileSize: 'Size of the code',
  elements: 'Elements',
  scripts: 'Script elements',
  handlers: 'Event handlers and script links',
  external: 'References to other servers',
  embeddedImages: 'Embedded images',
  activeContent: (scripts: number, handlers: number) =>
    `This SVG contains ${pluralize(scripts, 'script element')} and ${pluralize(handlers, 'event handler or script link', 'event handlers or script links')}. They did not run here, but they would if the file were opened directly or placed inline in a web page.`,
  externalContent: (count: number) =>
    `This SVG refers to files on other servers ${pluralize(count, 'time')}. The preview does not load them, so it may look incomplete.`,
  foreignObjects: (count: number) =>
    `It contains ${pluralize(count, 'foreignObject element')}, which embed HTML. Browsers draw them in an image, but other programs often ignore them.`,
  addedNamespace:
    'The <svg> element has no xmlns attribute, and browsers will not show such a file as an image. The preview adds xmlns="http://www.w3.org/2000/svg"; add it to your file too.',
  noSize:
    'The SVG states neither width and height nor a viewBox, so browsers draw it at their default size of 300 × 150.',
  safety:
    'The preview is drawn as an image: scripts in it never run, and nothing it refers to is fetched.',
  sample: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b7c78"/>
      <stop offset="1" stop-color="#7cc6c2"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="16" fill="url(#sky)"/>
  <circle cx="84" cy="36" r="14" fill="#ffd166"/>
  <path d="M0 96 L36 60 L60 84 L80 66 L120 100 V120 H0 Z" fill="#073b3a"/>
</svg>`,
});
