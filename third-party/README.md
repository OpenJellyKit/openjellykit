# Third-party records

What the site redistributes but npm cannot describe: the source and the licence texts of the
engines served from `public/vendor/`, and the copies of other projects that Next.js bundles into
the site's own scripts.

A compiled engine is one npm package with many other projects linked into it. Its `package.json`
names one licence and, often, ships no licence file at all. The facts a redistributor needs (which
libraries are inside, under which licences, built from exactly which source) are written down here
by hand, checked against the binaries by tests, and used to generate the files the site serves.

Nothing here is a statement about what the law requires. It records facts: versions, commits,
licence names and the texts upstream publishes.

## Files

| File                     | What it is                                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engines.json`           | One record per engine: the npm packages it is served from, the commit each was built from, how it was built, and every library inside it with its licence.                        |
| `bundled.json`           | The copies of other projects that an installed package (today `next`) carries into the browser: React, Node polyfills, legacy-browser polyfills, with versions and licence files. |
| `standard-licenses.json` | Which standard licence texts to keep, and the commit of the SPDX licence list they come from. Used only for packages that publish no licence file of their own.                   |
| `texts/`                 | The licence files themselves, downloaded byte for byte from the commits named in the two files above. Never edit them.                                                            |
| `texts.lock.json`        | For every file in `texts/`: the URL it was downloaded from, its size and its SHA-256. A test fails if a text is missing, altered, or no longer matches its record.                |

## What is done with them

- `scripts/copy-vendor.mjs` places beside each engine in `public/vendor/` a `LICENSE.txt`, a
  generated `SOURCE.txt` and, for compiled engines, a `third-party/<library>/` folder with that
  library's licence files. All of them are listed in `vendor-manifest.json`.
- `scripts/generate-licenses.mjs` turns the records into the engine sections of the `/licenses/`
  page.
- `scripts/licenses/licenses.test.mjs` checks the records against reality: the versions equal the
  installed and locked ones, the version strings and configure options are present in the binaries,
  and every copyleft component is covered by a named exception in `scripts/licenses/policy.mjs`.

## The fields of `engines.json`

Per engine: `title`, `summary` (shown on the page, so facts only), `packages`, `build`,
`components`, and optionally `configure`, `markers` and `markerFiles`.

- **`packages[]`**: `name`, `version`, `license`, `served` (folder under `public/`), `role`,
  `commit` (40 characters) and `commitSource`, a sentence saying how that commit was identified.
  Prefer, in this order: the `gitHead` the npm registry records; an upstream tag; the commit that
  set the version. Say which it is. `licenseText` names a file under `texts/` to use when the
  package ships no licence file.
- **`build`**: the repository, the build files and the command for each compiled package.
- **`components[]`**: each library inside the engine: `name`, `version`, `license`, and either
  `repository` + `ref` + `refType` (`tag`, `branch`, `submodule` or `commit`) + `commit` + `texts`
  (paths of its licence files in that repository), or `packageTexts` when the licence file already
  ships inside the npm package. A branch also needs `commitDate`, because a branch can move.
  Set `copyleft: true` for GPL, LGPL and similar: the gate then insists on a named exception.
- **`markers`** / **`markerFiles`**: strings that must be found inside the named binaries, such as
  an embedded version banner. They are how a test notices that a record describes a different build
  from the one installed.

## The fields of `bundled.json`

Keyed by the package that carries the copies. `version` is the version of that package the record
describes; the build fails when another is installed. `title` and `summary` are shown on the page.
Each of `components[]`: `id`, `name` (the npm name of the project), `version`, `license`, `role`,
`versionSource` (a sentence saying where the version comes from), `markers` (strings that must be
found in the named files of the installed carrier) and either `packageTexts` (licence files inside
the carrier) or `repository` + `ref` + `refType` + `commit` + `texts`, as for an engine component.

To find what next puts into the scripts, build and search `out/_next/static/` for
`next/dist/compiled/` paths, React's version string and the polyfills `index.html` loads with
`nomodule`. `e2e/licenses.spec.ts` does the same and fails when one of them is not listed.

## Updating an engine

Upgrading `pdfjs-dist`, `tesseract.js-core`, `@neslinesli93/qpdf-wasm`, `wasm-media-encoders`, `libheif-js` or any other vendored package is not
finished until its record is true again. The build fails until then.

1. Upgrade the package on the main branch (see `docs/DEPENDENCIES.md`).
2. Find the commit the new version was built from and update `packages[]`.
3. Read the build files at that commit and update `components[]`: every library, its version, the
   ref the build names and the commit that ref points at
   (`git ls-remote <repository> <ref>`). Add or remove libraries as the build did.
4. Update `markers` from the new binary and, for a copyleft exception, the version in
   `scripts/licenses/policy.mjs`. For an LGPL library served as a separate file (`mp3`, `heif`),
   also check its `copyright` notices against the named upstream files at the new commit, and that
   the build still compiles in nothing GPL (no HEVC encoder in libheif, for one). Its exception is
   for maintainers to update, like any other.
5. Download the texts: `node scripts/licenses/fetch-upstream-texts.mjs`. This is the only script in
   the repository that uses the network. Read the diff of `texts/`.
6. `pnpm vendor --update`, then `pnpm check && pnpm e2e`. Commit the records, the texts, the lock
   and `vendor-manifest.json` together.
7. Check that every link still resolves: `node scripts/licenses/check-links.mjs`.
