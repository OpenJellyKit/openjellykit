/**
 * The licence policy for everything the site ships to a browser.
 *
 * This file is the one place the rules live. `pnpm licenses:check` (part of
 * `pnpm check`, and of every build) applies them to the installed dependency
 * tree and fails when a package falls outside them. docs/DEPENDENCIES.md
 * explains the rules for people; this file is what the machine reads.
 *
 * Changing anything here is a decision for the maintainers, not for a tool
 * branch.
 */

/**
 * Licences a package may carry with no further review. All of them are
 * permissive: they ask for attribution (which the /licenses/ page and the
 * notice files provide) and place no conditions on the rest of the site.
 *
 * Deliberately absent: every GPL, LGPL and AGPL version, MPL, EPL, CDDL, SSPL,
 * the Creative Commons ShareAlike and NonCommercial licences, and anything
 * "source available". A package offered under a choice of licences passes when
 * one of the choices is listed here (dompurify: `MPL-2.0 OR Apache-2.0`).
 */
export const PERMISSIVE_LICENSES = new Map([
  ['MIT', 'MIT License'],
  ['MIT-0', 'MIT No Attribution'],
  ['ISC', 'ISC License'],
  ['0BSD', 'BSD Zero Clause License'],
  ['BSD-2-Clause', 'BSD 2-Clause License'],
  ['BSD-3-Clause', 'BSD 3-Clause License'],
  ['Apache-2.0', 'Apache License 2.0'],
  ['Zlib', 'zlib License'],
  ['BlueOak-1.0.0', 'Blue Oak Model License 1.0.0'],
  ['Unlicense', 'The Unlicense'],
  ['CC0-1.0', 'Creative Commons Zero 1.0'],
  // The Python Software Foundation licences: permissive, used by argparse.
  ['Python-2.0', 'Python License 2.0'],
  ['PSF-2.0', 'Python Software Foundation License 2.0'],
  // Attribution only. Used by data packages (caniuse-lite).
  ['CC-BY-4.0', 'Creative Commons Attribution 4.0'],
  // The usual licence for typefaces. It allows embedding and bundling; it
  // forbids selling the fonts on their own.
  ['OFL-1.1', 'SIL Open Font License 1.1'],
]);

/**
 * The copyleft components the site ships, each for one exact version. This is
 * the complete list: the gate fails on any other.
 *
 * An entry is not a general permission for its licence. It records that this
 * component, at this version, is shipped in a way that was looked at: as
 * separate files under `served`, never imported into the site's own bundles,
 * with its licence text beside it and its source identified on the /licenses/
 * page. `engine` names the record in third-party/engines.json that holds those
 * source references. Upgrading a component means repeating that review, which
 * is why the version is part of the entry.
 *
 * Two kinds:
 * - "package": an npm package whose own licence is copyleft.
 * - "bundled": copyleft material inside a package that is itself permissively
 *   licensed, where `component` is its id in the engine record.
 *
 * An entry with `form: SEPARATE_FILE.form` is an LGPL library allowed under
 * the separate-file rule in SEPARATE_FILE below, and carries what the rule
 * asks for: `files` (the served files that hold it), `copyright` (its notice,
 * and the file it was read from) and `source` (the upstream repository and tag
 * of each library in it). Machines hold it to that form: a test fails if code
 * under src/ imports the package (`name`, or `within` for "bundled"), and the
 * build fails if any of its code turns up in the site's own chunks
 * (scripts/licenses/separate-files.mjs).
 */
export const COPYLEFT_EXCEPTIONS = [
  {
    kind: 'bundled',
    name: 'Liberation Sans',
    version: '1.07.4',
    license: 'GPL-2.0 with the Liberation font exception',
    within: 'pdfjs-dist',
    engine: 'pdfjs',
    component: 'liberation-sans',
    served: 'vendor/pdfjs/standard_fonts/',
    reason:
      'Four fallback font files that pdf.js ships and fetches when a PDF uses Helvetica or Arial without embedding it. Served unmodified as separate files under /vendor/pdfjs/standard_fonts/ under the Liberation font exception.',
  },
  {
    kind: 'bundled',
    form: 'separate-file',
    name: 'LAME',
    version: '3.100',
    license: 'LGPL-2.0-or-later',
    within: 'wasm-media-encoders',
    engine: 'mp3',
    component: 'lame',
    served: 'vendor/mp3/',
    files: ['vendor/mp3/mp3.wasm'],
    condition: 'Served as a separate unmodified file; never imported into a bundle.',
    copyright: [
      { component: 'lame', notice: 'Copyright (c) 1999 Mark Taylor', file: 'include/lame.h' },
    ],
    reason:
      'The MP3 encoder for the audio tools: browsers can decode MP3 but none can encode it. Allowed under project policy as an LGPL library served as its own unmodified file (mp3.wasm, which the npm package ships beside its scripts) and loaded by URL in a worker. The package declares MIT for its own code; the site never imports the package, whose scripts carry the same encoder inline.',
  },
  {
    kind: 'package',
    form: 'separate-file',
    name: 'libheif-js',
    version: '1.23.5',
    license: 'LGPL-3.0',
    engine: 'heif',
    served: 'vendor/heif/',
    files: ['vendor/heif/libheif.js', 'vendor/heif/libheif.wasm'],
    // Messages its script prints, which a bundler would keep: how the build
    // recognises the script inside a chunk (scripts/licenses/separate-files.mjs).
    bundleMarkers: ['Could not get image data for id', 'Could not create HEIF context'],
    condition: 'Served as a separate unmodified file; never imported into a bundle.',
    copyright: [
      {
        component: 'libheif',
        notice: 'Copyright (c) 2017-2025 Dirk Farin',
        file: 'libheif/api/libheif/heif.h',
      },
      {
        component: 'libde265',
        notice: 'Copyright (c) 2013-2014 struktur AG, Dirk Farin',
        file: 'libde265/de265.h',
      },
    ],
    reason:
      'The HEIF and HEIC decoder for the image tools: most browsers cannot open the photos phones save in this format. Allowed under project policy as an LGPL library served as its own unmodified files (libheif.wasm and the script that starts it) and loaded by URL in a worker. Its build decodes only; it contains no HEVC encoder (x265 is GPL and is not in it).',
  },
];

/**
 * Project policy for the GNU LGPL. An LGPL library may ship in one form only:
 * served from the site's own origin as its own, unmodified file that the site's
 * code loads at run time by its URL, never compiled into the site's own
 * scripts. Each such library is still a named entry in COPYLEFT_EXCEPTIONS, for
 * one exact version, with `form` set to `SEPARATE_FILE.form`. Nothing else
 * changed: GPL, AGPL and MPL stay refused in this form as in any other, and an
 * LGPL package that would be bundled stays refused.
 */
export const SEPARATE_FILE = {
  form: 'separate-file',
  /** The licences the form is open to: every version of the GNU LGPL, and no other. */
  licenses: /^LGPL-(?:2\.0|2\.1|3\.0)(?:-only|-or-later|\+)?$/,
  condition: 'Served as a separate unmodified file; never imported into a bundle.',
};

/**
 * Packages whose `license` field is not a usable SPDX expression. Each entry
 * applies only while the package still declares exactly `declared`, so a
 * change upstream sends the package back through the gate.
 */
export const LICENSE_CORRECTIONS = [
  {
    name: 'geist',
    declared: 'SIL OPEN FONT LICENSE',
    license: 'OFL-1.1',
    evidence: 'LICENSE.txt in the package is the SIL Open Font License, Version 1.1.',
  },
  {
    name: 'duck',
    declared: 'BSD',
    license: 'BSD-2-Clause',
    evidence: 'LICENSE in the package is the two-clause BSD text.',
  },
];

/**
 * devDependencies whose output is shipped to browsers. They run at build time,
 * but what they emit lands in the site's own files, so they are checked and
 * listed like `dependencies`. A test fails when a stylesheet under src/
 * imports a package that is in neither list.
 */
export const SHIPPED_DEV_DEPENDENCIES = [
  // src/app/globals.css imports it: its base styles and the utility classes it
  // generates are the stylesheet every page loads.
  'tailwindcss',
];

/**
 * Native binaries for one platform that the gate leaves out: programs the
 * build machine runs, which a browser cannot load. Which of them is installed
 * depends on the machine, so they are not listed on the page either.
 *
 * A package is left out only when it is reached through an optional
 * dependency, declares an operating system, CPU or C library other than
 * WebAssembly, and matches an entry here by name and by its exact licence
 * field. Its own dependencies are still checked. Any other package that
 * declares a platform is checked and listed like every other package, so a new
 * native package with a copyleft licence fails the gate until it is named here.
 */
export const NATIVE_BINARIES = [
  {
    name: /^@next\/swc-(?!.*wasm)[a-z0-9-]+$/,
    licenses: ['MIT'],
    reason: 'The SWC compiler that next runs while building.',
  },
  {
    name: /^@next\/safe-image-optimization-(?!.*wasm)[a-z0-9-]+$/,
    licenses: ['MIT'],
    reason:
      'The image decoders next uses to optimise images on a server; a static export has none.',
  },
  {
    name: /^@img\/sharp-(?!libvips-)(?!.*wasm)[a-z0-9-]+$/,
    licenses: ['Apache-2.0', 'Apache-2.0 AND LGPL-3.0-or-later'],
    reason:
      'The sharp image library that next can use on a server; the Windows builds carry libvips inside them.',
  },
  {
    name: /^@img\/sharp-libvips-(?!.*wasm)[a-z0-9-]+$/,
    licenses: ['LGPL-3.0-or-later'],
    reason: 'The libvips library that the sharp builds above load on a server.',
  },
  {
    name: /^@napi-rs\/canvas-(?!.*wasm)[a-z0-9-]+$/,
    licenses: ['MIT'],
    reason: 'The canvas that pdfjs-dist can use under Node.js; in a browser it uses the real one.',
  },
];

/**
 * Packages the /licenses/ page lists in its own "Fonts and icons" section in
 * addition to the full package list.
 */
export const FONTS_AND_ICONS = new Map([
  ['geist', 'The typefaces used across the site: Geist Sans and Geist Mono.'],
  ['lucide-react', 'The icons used in the interface.'],
]);

/**
 * Facts about a package that its own metadata does not state, shown next to it
 * on the /licenses/ page. Keep these to what can be checked.
 */
export const PACKAGE_NOTES = new Map([
  [
    'next',
    'It bundles copies of other projects into the pages, among them its own React; they are listed under "Inside Next.js" with the versions that ship.',
  ],
  ...['react', 'react-dom', 'scheduler'].map((name) => [
    name,
    `The browser does not run this copy: next uses its own copy of ${name} instead, listed under "Inside Next.js" with the version that ships.`,
  ]),
  [
    'tailwindcss',
    'A build tool. Its base styles and the utility classes it generates are part of the stylesheet every page loads.',
  ],
  [
    '@tesseract.js-data/eng',
    'The package declares MIT and contains no licence file. It holds English trained data for Tesseract; the Tesseract project publishes its trained data under Apache-2.0 (https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE).',
  ],
  [
    '@zxcvbn-ts/language-en',
    'The package declares MIT and contains no licence file. Its NOTICE.md says its list of common words is derived from OpenSubtitles 2024 data, published through OPUS under the Open Data Commons Attribution License (ODC-BY); that notice is reproduced in full.',
  ],
  ...['unicode-character-name', 'unicode-character-properties'].map((name) => [
    name,
    'The package declares MIT for its code. Its tables are derived from the Unicode Character Database, © Unicode, Inc., which Unicode publishes under the Unicode License v3 (https://www.unicode.org/license.txt); the header of its script says so.',
  ]),
  [
    'unicode-emoji-json',
    'The package declares MIT for its code. Its data is derived from the Unicode emoji data files, © Unicode, Inc., which Unicode publishes under the Unicode License v3 (https://www.unicode.org/license.txt).',
  ],
  [
    'figlet',
    "The package declares MIT for its code. Its fonts were drawn by many people; each font's credit and terms are in the comment at the head of its file.",
  ],
  [
    '@zxcvbn-ts/language-common',
    'The package declares MIT and contains no licence file. Its NOTICE.md says its password list comes from a corpus its compiler released to the public domain, and its word list from the EFF, whose website places its material under CC BY 4.0; that notice is reproduced in full.',
  ],
]);
