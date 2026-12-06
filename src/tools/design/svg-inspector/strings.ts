import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/svg-inspector', {
  inputLabel: 'SVG markup',
  inputPlaceholder: 'Paste SVG markup, starting with <svg …>',
  dropFile: 'Or open an .svg file',
  dropHint: 'The file is read on this device and never uploaded.',
  resultTitle: 'Report',
  emptyHint: 'Paste SVG markup or open an .svg file to see its size, contents and any risky parts.',
  readingFile: 'Reading the file…',
  analysing: 'Analysing…',

  notSvgRoot: (name: string) => `This is XML, but its root element is <${name}>, not <svg>.`,
  invalidXml: 'This SVG is not well-formed XML, so browsers would refuse to show it.',
  xmlProblem: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  tooComplex:
    'This SVG is nested too deeply to analyse. Real drawings rarely go beyond a few dozen levels.',

  safeSummary: 'No scripts, event handlers or external references were found.',
  dangerSummary: (count: number) =>
    `${pluralize(count, 'risky item')} found, including content that can run code.`,
  warnSummary: (count: number) =>
    `${pluralize(count, 'item')} to review: nothing runs code, but some content reaches outside the file.`,
  infoSummary: (count: number) =>
    `${pluralize(count, 'note')}: nothing runs code or loads from elsewhere.`,

  renderedSize: 'Rendered size',
  sizePx: (width: string, height: string) => `${width} × ${height} px`,
  fromAttributes: 'From width and height',
  fromMixed: 'One side from the viewBox proportions',
  fromViewBox: 'From the viewBox: no width or height set',
  fromDefault: 'No fixed size: browsers use 300 × 150',
  elements: 'Elements',
  depth: 'Deepest nesting',
  fileSize: 'Size',

  rootTitle: 'Root element',
  width: 'width',
  height: 'height',
  viewBox: 'viewBox',
  preserveAspectRatio: 'preserveAspectRatio',
  namespace: 'Namespace',
  notSet: 'not set',
  invalidViewBox: 'Not four numbers with a positive width and height, so it is ignored.',
  noNamespace: 'Missing: as a standalone file or an <img> this will not display.',

  contentsTitle: 'Contents',
  ids: 'Elements with an id',
  comments: 'Comments',
  embeddedImages: 'Embedded images (data URLs)',
  textRuns: 'Text elements',
  editorData: 'Editor metadata elements',
  editorDataHint: 'Inkscape, Sodipodi, Illustrator and similar data that an optimizer can remove.',

  elementsTitle: 'Elements by tag',
  tagColumn: 'Tag',
  countColumn: 'Count',
  moreTags: (count: number) => `${pluralize(count, 'more tag')} not listed.`,

  findingsTitle: 'Findings',
  severityColumn: 'Severity',
  whatColumn: 'What',
  whereColumn: 'Where',
  valueColumn: 'Value',
  severityDanger: 'High',
  severityWarn: 'Review',
  severityInfo: 'Note',
  moreFindings: (count: number) => `${pluralize(count, 'more finding')} not listed.`,
  findingsNote:
    'Browsers do not run scripts or load external files when an SVG is shown with <img> or as a CSS background. These findings matter when the SVG is opened directly, inlined into a page or used with <object> or <iframe>.',

  kindScript: 'Script element',
  kindHandler: 'Event handler attribute',
  kindScriptUrl: 'Script URL',
  kindHtmlUrl: 'HTML document in a data URL',
  kindEmbed: 'Embedded HTML frame or plugin',
  kindForeignObject: 'foreignObject (HTML inside SVG)',
  kindExternal: 'External reference',
  kindStyleImport: 'Stylesheet @import',
  kindStyleUrl: 'External url() in CSS',
  kindStylesheetPi: 'External stylesheet instruction',
  kindAnimatedLink: 'Animation that changes a link',
  kindEntity: 'Entity declarations in the doctype',
  kindExternalDtd: 'External doctype reference',
  kindLink: 'Hyperlink',
  doctype: 'doctype',

  sample: `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with Inkscape (http://www.inkscape.org/) -->
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
     width="64mm" height="24mm" viewBox="0 0 64 24" version="1.1" id="badge">
  <sodipodi:namedview id="view1" pagecolor="#ffffff" inkscape:zoom="2.8"/>
  <defs>
    <style>
      @import url("https://fonts.example.com/css?family=Display");
      .label { font: 600 7px Display, sans-serif; fill: #ffffff; }
    </style>
    <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2f7fd8"/>
      <stop offset="1" stop-color="#1d5aa6"/>
    </linearGradient>
  </defs>
  <g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1">
    <rect width="64" height="24" rx="4" fill="url(#fill)" onclick="track('badge')"/>
    <text class="label" x="32" y="15" text-anchor="middle">Version 2.4</text>
    <a href="https://example.com/releases">
      <circle cx="56" cy="12" r="3" fill="#ffffff"/>
    </a>
  </g>
</svg>
`,
});
