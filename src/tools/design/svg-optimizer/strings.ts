import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/svg-optimizer', {
  inputLabel: 'Original SVG',
  inputPlaceholder: 'Paste SVG markup, or open or drop an .svg file',
  outputLabel: 'Optimized SVG',

  precision: 'Decimal places',
  precisionHelp:
    'Coordinates are rounded to this many places. 2 or 3 is invisible at normal sizes.',
  multipass: 'Repeat until nothing changes',
  keepIds: 'Keep ids',
  keepIdsHelp: 'Turn on when CSS or scripts outside the file refer to elements by id.',
  removeScripts: 'Remove scripts and event handlers',
  removeScriptsHelp: 'Drops <script> elements, on… attributes and javascript: links.',
  pretty: 'Indent the output',

  notSvg: (name: string) => `The document starts with <${name}>, not <svg>.`,
  invalidXml: 'This SVG is not well-formed XML, so it cannot be optimized.',
  xmlProblem: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  tooComplex: 'This SVG is nested too deeply to optimize.',

  smaller: (before: string, after: string, change: string) => `${before} → ${after} (${change}).`,
  unchanged: (size: string) => `${size}: already as small as these settings make it.`,
  larger: (before: string, after: string, change: string) =>
    `${before} → ${after} (${change}). Indenting adds whitespace; turn it off for the smallest file.`,

  previewTitle: 'Preview',
  before: 'Before',
  after: 'After',
  beforeAlt: 'The original SVG, drawn as an image',
  afterAlt: 'The optimized SVG, drawn as an image',
  previewEmpty: 'The original and the optimized drawing appear here side by side.',
  previewNote:
    'Drawn as images, so scripts do not run and external files are not loaded. Compare the two for any visible change.',
  previewNoNamespace:
    'This SVG has no xmlns="http://www.w3.org/2000/svg" on its root, so browsers will not draw it as an image.',

  sample: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Generator: Adobe Illustrator 27.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg
   xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
   xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
   xmlns="http://www.w3.org/2000/svg"
   xmlns:svg="http://www.w3.org/2000/svg"
   version="1.1"
   id="svg8"
   width="96.000000"
   height="96.000000"
   viewBox="0 0 96.000000 96.000000">
  <sodipodi:namedview
     id="base"
     pagecolor="#ffffff"
     bordercolor="#666666"
     inkscape:zoom="4.0000000"
     inkscape:cx="48.000000"
     inkscape:cy="48.000000"
     inkscape:current-layer="layer1" />
  <metadata
     id="metadata5">
  </metadata>
  <defs
     id="defs2" />
  <g
     inkscape:label="Layer 1"
     inkscape:groupmode="layer"
     id="layer1">
    <g
       id="g12">
      <circle
         style="fill:#ffcc00;fill-opacity:1.000000;stroke:none;stroke-width:1.000000"
         id="path10"
         cx="48.000000"
         cy="48.000000"
         r="40.000000" />
      <path
         style="fill:none;stroke:#333333;stroke-width:4.000000;stroke-linecap:round;stroke-opacity:1"
         d="M 30.123456,58.000000 C 36.000000,68.666667 60.000000,68.666667 65.876544,58.000000"
         id="path14" />
      <ellipse
         style="fill:#333333;fill-opacity:1"
         id="path16"
         cx="36.000000"
         cy="40.000000"
         rx="4.000000"
         ry="6.000000" />
      <ellipse
         style="fill:#333333;fill-opacity:1"
         id="path18"
         cx="60.000000"
         cy="40.000000"
         rx="4.000000"
         ry="6.000000" />
    </g>
  </g>
</svg>
`,
});
