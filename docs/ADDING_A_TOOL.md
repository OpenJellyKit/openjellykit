# Adding a tool

This is the complete guide for building one tool: the contract every tool folder fulfils (version
2). Read it once, start from the scaffold, and use the exemplar tools as references. Everything you
need is in your tool's own folder, in the shared kit (`@/shells`, `@/ui`, `@/lib`) and in the
shared engines (`@/engines/<family>`).

- [The one rule](#the-one-rule)
- [Tool, preset or engine?](#tool-preset-or-engine)
- [Quick start](#quick-start)
- [Anatomy of a tool folder](#anatomy-of-a-tool-folder): `meta.ts`, `strings.ts`, `options.ts`,
  `logic.ts`, `logic.test.ts`, `Tool.tsx`, `tool.e2e.ts`
- [What a tool takes and makes](#what-a-tool-takes-and-makes): `accepts`, `produces`, `limits`
- [Flags](#flags)
- [Presets](#presets)
- [Engines](#engines)
- [Strings](#strings)
- [Choosing a shell](#choosing-a-shell)
- [Heavy libraries](#heavy-libraries) · [Data and binary assets](#data-and-binary-assets) ·
  [Offline](#offline) · [Web Workers](#web-workers)
- [Privacy and security rules](#privacy-and-security-rules) · [Accessibility](#accessibility)
- [Safari and Firefox](#safari-and-firefox)
- [Testing](#testing) · [Definition of done](#definition-of-done)
- [When the kit is not enough](#when-the-kit-is-not-enough) · [Common mistakes](#common-mistakes)

## The one rule

**A tool's work touches only `src/tools/<category>/<slug>/`.**

A tool needs no edits to shared files: the registry, routes, search, sitemap and smoke tests find
your folder automatically. If you need a shared change, open a separate issue or pull request (see
[When the kit is not enough](#when-the-kit-is-not-enough)).

In particular, do not edit: `package.json`, `pnpm-lock.yaml`, anything in `src/lib`, `src/ui`,
`src/shells`, `src/strings`, `src/site`, `src/app`, `src/content`, `scripts`, `e2e`,
config files, or another tool's folder. Do not commit `src/generated/` or `public/vendor/` (both
are gitignored and rebuilt on every command).

The one exception is a shared engine your PR adds or updates: `src/engines/<family>/` (see
[Engines](#engines)).

The rule is checked, not just stated. Before opening a pull request, run:

```bash
pnpm guard:tool-branch --allow <category>               # e.g. --allow text; several: --allow pdf,image
pnpm guard:tool-branch --allow pdf --engine pdf-pages   # a PR that also adds or updates an engine
```

It compares your branch (commits and uncommitted changes alike) with where it left `main` (or
`origin/main`, whichever is later) and fails, listing the offending paths and why, if anything
outside your new `src/tools/<category>/<slug>/` folders (and any engines named with `--engine`)
was added, changed, moved or deleted. A tool that already existed there counts as outside, even in
your category, and so does any symbolic link. `--base <ref>` compares against something other than
`main`; `--edit <category>/<slug>` (or `--tool <category>/<slug>`) allows changes to an existing
tool when updating one. Without `--allow` it accepts new tool folders in any category. CI and
maintainers run it on tool pull requests.

## Tool, preset or engine?

Before writing code, decide which of three things your route is:

| The route…                                                                                                                                           | Build                                                                                                                                 | Its folder holds                                            | Example                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| is another tool opened with different starting options: same interface, same code, and the person could get there by changing the options themselves | **a preset** of that tool ([Presets](#presets))                                                                                       | `meta.ts` only                                              | `code/base64-decoder` is `code/base64` with Direction set to Decode             |
| needs its own interface or behaviour, but its core logic is the same as other tools'                                                                 | **a thin tool on a shared engine** ([Engines](#engines)); if the engine does not exist, propose it: do not create it in a tool branch | the full tool; `logic.ts` mostly calls `@/engines/<family>` | `code/base64`, `code/jwt-decoder` and `security/hash-generator` all need Base64 |
| does something no other route does                                                                                                                   | **a tool of its own**                                                                                                                 | the full tool                                               | `business/loan-calculator`                                                      |

How to tell them apart:

- If you would copy the host's `Tool.tsx` and change two default values, it is a **preset**. Never
  copy a tool.
- If you would copy a function out of another tool's `logic.ts`, that function belongs in an
  **engine**. Tools cannot import each other (lint enforces it), and copies drift.
- If the route needs a control or a layout the other tool does not have, it is **not** a preset:
  presets cannot add or remove options, only choose their starting values.
- A hub and its variants ("image converter" plus "JPG to PNG", "PNG to WebP"…) are one tool and
  several presets. Build the hub first, with its fields in `options.ts`.

## Quick start

```bash
pnpm new:tool <category> <slug> --shell <pattern>   # a tool:   pnpm new:tool text slug-generator --shell text
pnpm new:tool <category> <slug> --preset-of <id>    # a preset: pnpm new:tool image jpg-to-png --preset-of image/image-converter
pnpm dev                                            # http://localhost:3000/<category>/<slug>/
```

Then, for a tool:

1. Write the logic in `logic.ts`, test-first in `logic.test.ts`.
2. Build the UI in `Tool.tsx` on top of a shell. Put every word it shows in `strings.ts`.
3. Replace every `TODO` in `meta.ts` with real copy, and declare what the tool takes and makes.
4. While iterating, run only your tool's checks:

   ```bash
   pnpm test:tool <category>/<slug>   # its unit tests, its engines' tests and the validation of its meta.ts
   pnpm e2e:tool <category>/<slug>    # builds, then its page in every browser, offline, and its own tool.e2e.ts
   ```

5. Before opening a pull request: `pnpm check`, then `pnpm guard:tool-branch --allow <category>`.
   Both must pass. `pnpm check` builds once; do not run `pnpm e2e` as well unless you want the whole
   suite (CI runs it).

For a preset, steps 1 and 2 do not exist: write `meta.ts`, then run the same checks.

Category ids are fixed: `pdf`, `image`, `media`, `code`, `data`, `text`, `design`, `calc`,
`security`, `business`, `social`, `files`. Slugs are kebab-case and unique within a category. The
route is `/<category>/<slug>/`.

**Ports.** The end-to-end suite derives a port from the checkout path (so multiple worktrees do not
collide) and never reuses an existing server. Set `E2E_PORT=<number>` if the derived port is taken.
`pnpm dev` and `pnpm serve` take `--port <number>` and report clearly when their port is in use.

## Anatomy of a tool folder

```
src/tools/<category>/<slug>/
  meta.ts          what the route is: title, copy, keywords, what it takes and makes, flags
  strings.ts       every word the running tool shows, in one table
  options.ts       the tool's option fields (required if anything is a preset of this tool)
  logic.ts         pure functions, no React, no DOM: where correctness lives
  logic.test.ts    Vitest tests for logic.ts, including edge cases
  Tool.tsx         the client UI, default-exported, built on a shell
  tool.e2e.ts      optional: a browser test of this tool, run in every browser
  *.worker.ts      optional: a Web Worker for heavy compute
  *.ts / *.tsx     optional: any other private modules the tool needs
```

`meta.ts`, `logic.ts`, `logic.test.ts` and `Tool.tsx` are required for a tool; the registry
generator refuses a folder that is missing one. `strings.ts` is required as soon as the tool shows
a word (lint enforces it). A **preset** folder holds `meta.ts` and nothing else (it may add
`tool.e2e.ts`).

### meta.ts

```ts
import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-formatter', // must equal the folder name
  category: 'code', // must equal the parent folder name
  title: 'JSON Formatter & Validator',
  description:
    'Format, minify and validate JSON, with the exact line and column of any syntax error.',
  intro: 'One or two paragraphs…\n\nSecond paragraph…',
  keywords: ['beautify', 'pretty print', 'minify', 'lint'],
  related: ['data/csv-json-converter', 'code/base64'],
  flags: { heavy: true, needsWorker: true }, // optional
  howItWorks: ['Step or fact one.', 'Step or fact two.'],
  faq: [{ q: 'A real question?', a: 'A direct answer.' }],
  accepts: {
    kinds: ['application/json', 'text/plain'],
    maxFiles: 1,
    action: 'Format',
    intent: 'edit',
    relevance: 90,
    bestFor: ['application/json'],
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
```

| Field         | Rules (enforced by `pnpm test` and by the production build, except where marked)                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`       | 3 to 60 characters, Title Case (joining words like "to" may stay lower case), no trailing punctuation, unique across the site. The page title built from it must come to 30 to 65 characters ([below](#titles-and-descriptions-in-search-results)). |
| `description` | One full sentence, **100 to 160 characters**. Used in listings, search and the meta description.                                                                                                                                                    |
| `intro`       | 120 to 900 characters. Paragraphs separated by a blank line (`\n\n`).                                                                                                                                                                               |
| `keywords`    | 3 to 24 lowercase terms, no repeats. Write what people search for that is **not** already in the title (review checks this, not a test).                                                                                                            |
| `related`     | 2 to 8 ids (`category/slug`), not the tool itself. Optional on a preset.                                                                                                                                                                            |
| `howItWorks`  | 2 to 6 entries of 20 to 320 characters. Optional on a preset.                                                                                                                                                                                       |
| `faq`         | 2 to 6 entries. Each question ends in `?`; each answer is 20 to 600 characters.                                                                                                                                                                     |
| `accepts`     | What the tool takes: file kinds, counts, the action label. [Below](#what-a-tool-takes-and-makes).                                                                                                                                                   |
| `produces`    | What the tool makes, as file kinds.                                                                                                                                                                                                                 |
| `limits`      | How much the tool takes. The shells refuse more with a message.                                                                                                                                                                                     |
| `flags`       | Facts about how the tool runs that the page and the platform act on. [Below](#flags).                                                                                                                                                               |
| `preset`      | Makes the route a preset of another tool. [Below](#presets).                                                                                                                                                                                        |

Things worth knowing:

- **`related` lists closely related tools by `<category>/<slug>` id.** Ids of tools that do not
  exist yet are skipped when the page renders and the list is topped up from the same category.
- **Keywords are the tool's synonyms for search.** Think about what someone types when they do not
  know the tool's name: "beautify", "shrink photo", "join pdf". Site-wide synonyms (image/picture,
  merge/combine…) already exist in `src/content/synonyms.ts`; do not repeat them.
- **Never write the site's name** in copy. It lives only in `src/site.config.ts`. Say "this tool" or
  "this site". A test fails if the name appears.
- **Write for a person.** Plain, specific, honest. Say what the tool does and what its limits are.
- `meta.ts` is loaded on the server and in tests: import nothing but `defineTool`. It is plain
  data; write `preset` and every id as literal strings.

#### Titles and descriptions in search results

Search results show about 65 characters of a title and 160 of a description, and rewrite a title
that says too little. So every page of the site is held to two ranges, by `pnpm test`, by the
production build, and again over the finished export by `scripts/site-health.mjs` (the last step
of `pnpm build`):

- **The page title is 30 to 65 characters.** It is not your `title` alone: it is your `title`, then
  the site name (`JSON Formatter & Validator · <site>`). When that is under 30 characters, your
  category's label is put between them (`Crop PDF · PDF Tools · <site>`); when it is over 65, the
  site name is dropped. `toolDocumentTitle` in `src/site/metadata.ts` builds it, and validation
  measures exactly that string with the configured site name. If it still fails, the title itself
  is too short or too long: make it say what the tool does (`Crop PDF Pages`, not `Crop`), never
  pad it.
- **The description is 100 to 160 characters,** one sentence that says what the tool does and the
  detail that sets it apart: the formats, the options, what happens to the file. "Convert images."
  is too short; add what someone would want to know before clicking, not filler such as "fast and
  easy".

### strings.ts

Every word the running tool shows: labels, placeholders, messages, the sentences of a readout,
sample input. See [Strings](#strings).

```ts
import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/json-formatter', {
  indent: 'Indent',
  sortKeys: 'Sort keys',
  invalid: 'That is not valid JSON.',
  position: (line: number, column: number) => `Line ${line}, column ${column}`,
  keys: (count: number) => pluralize(count, 'key'),
});
```

### options.ts

The tool's option fields, as a module of their own with no React in it. `Tool.tsx` imports them for
the shell, `logic.ts` imports the type of their values, and the build reads them to check the
values of every preset of this tool. The scaffold writes it. Every tool has one; a tool with no
options exports an empty `fields`, so that a preset of it can still be declared.

```ts
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, min: s.minify }, '2'),
  sortKeys: field.toggle(s.sortKeys),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
```

**A tool that is, or may become, the host of a preset must keep its fields here**, exported as
`fields`. Every existing tool already does. If a host lacks `options.ts` or a field your preset
needs, update the host in its own pull request (or pass `--edit <id>` to `pnpm guard:tool-branch`).

### logic.ts

Pure, framework-free functions. This is the part that must be right, and the part the tests cover.

- No React, no `@/ui`, no `@/shells` (lint enforces this). `@/lib/*` and `@/engines/*` are fine.
- No DOM where you can avoid it. Take bytes, strings and numbers in; give them back. Decoding an
  image or drawing to a canvas belongs in `Tool.tsx`; the arithmetic that decides _what_ to draw
  belongs here.
- Throw `ToolError` (from `@/lib/errors`) for expected failures. Its message is shown to the person
  exactly as written, so write it for them, in `strings.ts`:
  `new ToolError(s.invalid, { detail: s.position(3, 8) })`. Anything else that is thrown is treated
  as a bug and shown with a generic lead-in.
- Make randomness and time injectable so tests are deterministic:
  `generatePassword(options, random = secureRandomInt)`, `inspectJwt(token, nowMs = Date.now())`.
- Import heavy libraries **inside** the async function that needs them:
  `const { PDFDocument } = await import('pdf-lib');`. See [Heavy libraries](#heavy-libraries).

### logic.test.ts

Tests are the definition of "works". Cover, at minimum:

- the main behaviour, with independently known answers (published test vectors, a second
  implementation such as `node:crypto`, values you can verify by hand);
- every option;
- empty input, whitespace-only input, very large input where relevant;
- Unicode: accents, emoji, non-Latin scripts, astral characters;
- every error path, asserting the message a person will see;
- boundaries: zero, negatives, rounding, off-by-one positions, first and last items;
- hostile input: a column or key named `__proto__`, a header that lies about a size, nesting deep
  enough to overflow the stack, a pattern or a pair of texts chosen to be slow;
- round trips where a tool is reversible (encode then decode, zip then unzip).

Prefer properties over examples when you can: "the parts always rebuild both inputs", "the
schedule's principal always sums to the amount", "every unit converts there and back".

Tests run in plain Node by default. If a test truly needs a DOM, add
`// @vitest-environment jsdom` as the first line of that test file.

### Tool.tsx

```tsx
'use client';

import { TextTransformShell } from '@/shells';
import { formatJson } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'formatted.json', mime: 'application/json' }}
      transform={(input, options) => formatJson(input, options).output}
    />
  );
}
```

- Starts with `'use client'` and default-exports one component that takes no props.
- Tools render **on the client only**, after hydration. You may use `window`, `localStorage`,
  canvas and so on during render without causing hydration errors.
- `fields` is a **module-level constant** (in `options.ts`), never built inside the component.
- Do not repeat in props what `meta.ts` declares. A shell takes the accepted file types, the file
  counts and the limits from `meta.ts`; pass `accept` only to narrow them.
- Import from your own folder with relative paths (`./logic`). Importing another tool, or reaching
  out with `../`, is a lint error.

### tool.e2e.ts

Optional, and the right place for a browser test of what is particular to your tool: the convert
button producing a real file, a preset opening in the right mode. It runs in Chromium at desktop
and phone width, in WebKit (desktop and iPhone) and in Firefox.

```ts
import { expect, openTool, test } from '@e2e/support';

test('decodes by default', async ({ page }) => {
  await openTool(page, 'code/base64-decoder');
  await page.getByRole('textbox', { name: 'Input' }).fill('aGVsbG8=');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('hello');
});
```

Take `test` and `expect` from `@e2e/support`, not from `@playwright/test` (a unit test fails if you
do not). Its `test` watches the page from start to end and fails a test that otherwise passed on
any console error, failed request or off-site request, so what your tool does with someone's input
is checked as well as its page load. `watchPage(page).assertClean()` checks at a point of your
choosing. If a test provokes an error on purpose, accept that one error with
`watchPage(page).allow(/pattern/, 'why it is expected')`; never to quiet a real fault.

`@e2e/support` also has the helpers the shared suite uses: `openTool`, fixtures built in memory
(`makePng`, `makePdf`, `makeWav`, `makeZip`) and readers for what a tool downloads (`savedFile`,
`pngSize`, `jpegSize`). Do not add files to `e2e/`; that directory is shared.

**Test by capability, never by browser.** What a browser offers a page does not follow from its
name: Playwright's WebKit on Linux, which CI runs, has `getUserMedia` but no `MediaRecorder`;
no phone has `getDisplayMedia`. A tool that needs one shows words in place of its control where it
is missing, and its test must prove whichever path the browser takes. For the capture tools,
`captureChoice(page, control, needs)` does it: it reads what the page's globals offer, checks the
page shows the control (returns true, go on) or the alert naming what is missing and no control
(returns false, stop there). Every test of a tool that calls `captureProblem` must start from it;
`scripts/capture-tests.test.mjs` fails otherwise. Where a capability is only needed to make a
fixture (recording a clip to feed a video tool), skip with the reason when it is missing.

## What a tool takes and makes

Three optional fields in `meta.ts` say what goes into a tool and what comes out. They are plain
data. The shells read them, so you do not repeat them in `Tool.tsx`; and the site offers your
tool to someone who arrives holding a matching file, and hands the file to it.

**That is the file launcher, and it is live.** Someone drops, pastes or picks a file on any page
and is shown the tools whose `accepts` fit it, ranked by what you declare here; the one they choose
opens with the file already in it. A tool built on a shell or a `Dropzone` receives the file with
no code of its own. `pnpm test` fails if a tool declares file kinds it has no way to receive, has a
file input but declares none, or is not offered for its own kinds (`src/site/file-reach.test.ts`).
So declare `accepts` truthfully: `relevance` and `bestFor` decide whether your tool is one of the
three suggestions or a row further down. The same test holds that the tool a common file is most
often brought for stays among those three (Compress for a PDF, Merge for several); if it fails in
your pull request, your tool claims more relevance than its band below allows. And list under
`demoteWhen` every state your tool cannot work in (`encrypted`, `undecodable`, `scanned`): the
launcher then sets it apart for such a file, where offering it would lead to an error.

### accepts

```ts
accepts: {
  kinds: ['application/pdf'],   // file kinds; [] for a tool that only recognises pasted text
  minFiles: 2,                  // fewest files the action needs. Default 1
  maxFiles: 1,                  // most files it takes. Default: no limit. A single-document tool: 1
  action: 'Merge',              // what the person is choosing. See below
  intent: 'organize',           // the group it is listed under
  relevance: 92,                // 0 to 100: how often someone holding such a file wants this
  bestFor: ['application/pdf'], // kinds for which this is the headline action
  boostWhen: ['large'],         // file signals that make the tool more apt
  demoteWhen: ['encrypted'],    // file signals under which the tool cannot work
  mixedKinds: true,             // takes files of different families together (video plus subtitles)
  mustInclude: ['video/*', 'application/x-subrip'], // with mixedKinds: one of each is required
  prefersMany: true,            // gets more useful with more files (images to PDF, zip)
  text: ['jwt'],                // kinds of pasted text the tool recognises
},
```

**`kinds`** are tokens from the table in `src/lib/file-kinds.ts`:

| Token               | Selects                                              |
| ------------------- | ---------------------------------------------------- |
| `'application/pdf'` | one kind, by its id                                  |
| `'image/*'`         | every kind whose id starts with `image/`             |
| `'image:raster'`    | every image kind except SVG (includes HEIC and TIFF) |
| `'textual'`         | every kind that decodes as text                      |
| `'*'`               | any file at all                                      |

A kind that is not in the table is a validation error, with the table named: if your tool takes a
format the table lacks, open an issue or separate PR to add it to `src/lib/file-kinds.ts`. Declare
what the tool **really** opens. A text tool that reads one file into its input declares
`maxFiles: 1`; a tool with no file input at all declares `kinds: []` and, if it recognises pasted
text, `text`.

**`action`** is what the person is choosing, verb first, sentence case, 2 to 32 characters, with no
tool name and no trailing punctuation: `Compress`, `Convert to PNG`, `Remove password`.

**`intent`** is one of `convert`, `compress`, `edit`, `organize`, `extract`, `inspect`, `protect`,
`create`.

**`relevance`**, calibrated consistently across the catalogue:

| Band   | Meaning                                        | Examples                                                      |
| ------ | ---------------------------------------------- | ------------------------------------------------------------- |
| 85–100 | The reason most people bring this kind of file | compress-pdf, merge-pdf (sets), image-compressor, heic-to-jpg |
| 60–84  | Common, clearly useful                         | split-pdf, pdf-to-jpg, image-cropper, trim-video, csv-to-json |
| 35–59  | Specialist but sensible                        | add-pdf-page-numbers, extract-pdf-images, audio-inspector     |
| 15–34  | Niche                                          | pdf-booklet, csv-transpose, hue-shift                         |
| 0–14   | An ingredient, not a destination               | social designers taking a background photo                    |

Format-specific converters (jpg-to-png) set `bestFor` to their input kind.

The file signals for `boostWhen` and `demoteWhen` (`large`, `encrypted`, `animated`, `scanned`,
`hasGps`, `manyPages`…) and the text signals for `text` (`jwt`, `json`, `base64`, `url`, `color`,
`unixTimestamp`, `prose`…) are listed in `src/lib/file-kinds.ts` as `FILE_SIGNALS` and
`TEXT_SIGNALS`.

### produces

```ts
produces: { kinds: ['image/png', 'image/jpeg'] },
```

What the tool makes, in the same tokens. List every format the options can produce.

### limits

```ts
limits: {
  maxInputBytes: 200 * 1024 * 1024, // largest single file. Default 2 GiB
  maxTextBytes: 5 * 1024 * 1024,    // largest text in a text input, in UTF-8 bytes. Default 5 MiB, at most 32 MiB
  maxFiles: 300,                    // most files at once. Default accepts.maxFiles, or 500
  maxTotalBytes: 1024 ** 3,         // largest combined size of the files. Default: none
  warnBytes: 50 * 1024 * 1024,      // per file: taken, with a warning that it may be slow. Default: none
},
```

The shells apply these to every way input arrives (typed, pasted, dropped, picked) **before
anything is read**, and say why: "photo.tiff is 310 MB. This tool takes files up to 200 MB." Without
them a 3 GB file or a 200 MB paste freezes the page, which is the worst thing a tool can do to
someone's work.

- Set them from what the tool can really handle on an ordinary laptop, and try it at the limit.
- State them in the FAQ when someone would otherwise be surprised. Copy and limits must agree: if
  the FAQ says "no size limit", there must not be one.
- A custom layout applies them itself with `useInputLimits()` from `@/ui`
  (`checkText`, `checkFile`, `admit`). See `text/text-diff/Tool.tsx`.
- A limit protects the page; it does not replace validation in `logic.ts` of sizes that come from
  _inside_ a file (canvas dimensions, page counts, uncompressed archive sizes).

## Flags

Facts about how the tool runs. The page tells the visitor what they mean, the platform acts on
them, and validation holds your copy to them. Set only the ones that are true.

| Flag             | Set it when                                                      | What it obliges the tool to do                                                                                                                                                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heavy`          | the tool downloads more than about 1 MB the first time it runs   | Load that code only when it is needed, and report the wait through the shell's `progress(fraction, label)`. The page says "Loads an engine on first use".                                                                                                                                                                                                     |
| `needsWorker`    | compute runs in a Web Worker                                     | Do the work through `createWorkerClient` and pass the abort signal on. The page says "Works in the background".                                                                                                                                                                                                                                               |
| `needsIsolation` | the tool cannot work without `SharedArrayBuffer`                 | Not available today: the site is not cross-origin isolated, and validation refuses the flag. A tool that cannot work without `SharedArrayBuffer` needs the platform to turn isolation on first; ask.                                                                                                                                                          |
| `network`        | the tool sends requests to an address the person enters          | Send a request only when the person asks for it, only to the address they entered, and only through the platform's request helper. Never contact a fixed or third-party address. Keep nothing of the exchange. The page says "Sends the requests you make", and your copy may not claim the tool works offline or that nothing leaves the device (validated). |
| `sandbox`        | the tool runs code the person supplies                           | Run that code only inside the platform's isolated frame or worker, never in the page: no `eval`, no `new Function`, no `blob:` page or script of your own. Give the sandbox only the input it needs and treat everything it returns as untrusted text. The page says "Runs your code in an isolated frame".                                                   |
| `persists`       | the tool keeps the person's content on the device between visits | Keep it only in the platform's document store, never in `localStorage` or a store of your own, so that it can be exported and "Erase local data" in Settings removes it. Offer export and delete in the tool. The page says "Keeps your work in this browser", and your copy may not claim that nothing is stored (validated).                                |

`network`, `sandbox` and `persists` are the three sanctioned exceptions to the privacy rules below.
The mechanisms they name (the request helper, the isolated frame, the document store) are provided
by the platform. **If the one your tool needs does not exist yet, the tool waits for it: do not
build your own.** A tool that needs none of the three sets none of them, and the rules apply in
full.

A preset declares no flags: it runs its host's code, so it has its host's.

## Presets

A preset is a route with a page, a title and copy of its own that renders another tool (its
**host**) with different starting values. `data/json-to-csv` is `data/csv-json-converter` opened
with the direction set to JSON → CSV. The host's other options stay available: a preset chooses
where the tool starts, not what it can do.

```bash
pnpm new:tool data json-to-csv --preset-of data/csv-json-converter
```

```ts
// src/tools/data/json-to-csv/meta.ts: the whole folder
import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-to-csv',
  category: 'data',
  title: 'JSON to CSV Converter',
  description: 'Flatten a JSON array into CSV rows that open cleanly in a spreadsheet program.',
  intro: '…written for this route…',
  keywords: ['json to excel', 'flatten json', 'export json'],
  faq: [
    { q: '…', a: '…' },
    { q: '…', a: '…' },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Convert to CSV',
    intent: 'convert',
    relevance: 70,
    text: ['json'],
  },
  produces: { kinds: ['text/csv'] },
  preset: { of: 'data/csv-json-converter', values: { direction: 'json-to-csv' } },
});
```

Rules, all checked by `pnpm test` and the build, with a message that says what to change:

- **The folder holds `meta.ts` only** (and optionally `tool.e2e.ts`). No `Tool.tsx`, no `logic.ts`.
- **`preset.of` is a tool with code of its own**: it exists, it is not itself a preset, and it
  keeps its fields in `options.ts`. A preset may live in a different category from its host.
- **`preset.values` are checked against the host's fields**: every name is one of the host's
  options and every value is one that control could produce (a choice that exists, a number in
  range, `true` or `false` for a toggle, a color as lower-case `#rrggbb`). Leave out what should
  keep the host's default.
- **The copy is the preset's own.** Title, description, intro, FAQ and keywords are required and
  must not be the host's, or the host's lightly reworded: a search engine treats two pages with
  the same text as one page. Write for the person who typed _this_ route's name.
- `related` and `howItWorks` are optional and default to the host's. The page always offers the
  host first among its related tools, because that is where the rest of the options are.
- If the host declares `accepts`, the preset declares its own: its own `action`, and `kinds` and
  `text` that are among the host's. It needs at least as many files as the host (`minFiles`) and
  takes no more (`maxFiles`, required when the host sets one). `produces` names only what the host
  makes. So a host lists in `accepts` and `produces` everything it handles in any of its modes,
  not only in its default one.
- `limits` may be tighter than the host's, never looser, measured against what the host really
  allows (its defaults included). A limit the preset leaves out stays as the host set it.
- No `flags`: the host's apply.

**Links.** Tools whose options live in the address (`CalculatorShell`, `VisualShell`) keep working
on a preset route. The address holds only what differs from where _that route_ starts, so a link
copied from a preset page reopens the same page in the same state, and Reset returns to the
preset's values, not the host's defaults.

**Custom layouts** get the same behaviour from `useFieldValues`, which every shell uses. If your
tool keeps option state some other way, read the starting values from `useToolRuntime()`.

**Making your tool a good host.** Model the thing a preset would change as a field, with a stable
value (`direction: 'json-to-csv'`, `format: 'png'`). Changing or removing a field value that a
preset uses fails that preset's validation, so the mistake is caught on your branch.

## Engines

An engine is logic that several tools share: a codec, a parser, a page-range grammar, a converter.
It lives in `src/engines/<family>/` and is imported as `@/engines/<family>`.

```
src/engines/<family>/
  index.ts         the public functions. The only file other code may import
  index.test.ts    its tests: the same standard as a tool's logic.test.ts
  strings.ts       its messages, under the namespace 'engines/<family>'
  *.ts             private modules
```

```ts
// src/tools/code/base64/logic.ts
import { decodeText, encodeText } from '@/engines/base64';
```

What an engine is and is not (lint enforces every line):

- **Framework-free.** No React, no `@/ui`, no `@/shells`, no icons. It runs in a unit test, in a
  worker and on the server alike.
- **It never knows who uses it.** An engine does not import a tool. It may import `@/lib/*` and
  other engines by family (`@/engines/base64`), never another engine's inner files.
- **Heavy code is lazy**, exactly as in a tool: `await import('papaparse')` inside the function.
  Importing an engine must cost a page nothing until it is called.
- **It returns facts, not sentences**, where a tool will want its own wording: rows, columns, the
  delimiter found. It throws `ToolError` with its own strings for failures that read the same
  everywhere ("That is not valid Base64.").
- **It is tested where it lives.** A tool's tests then cover only what the tool adds.
  `pnpm test src/engines/<family>` runs an engine's tests, and `pnpm test:tool <id>` runs them
  for every engine the tool imports. While changing an engine, also run `pnpm test:tool` for the
  tools that use it: they are the ones a change can break.

Browse `src/engines/` for existing shared engines (including `base64`, `csv`, `pdf-pages`, and many
others).

**Adding or changing an engine.** An engine is shared code, so it is outside a tool-only PR's
default scope. If a tool needs logic that several tools share, open an issue or propose the engine
in a PR (naming its functions and which tools will use it) and check the branch with
`pnpm guard:tool-branch --allow <category> --engine <family>`. Logic used by exactly one tool stays
in that tool.

**Shared components** follow the same idea on the UI side. A capability with an interface (such as a
page thumbnail grid or PDF stage) lives in `src/ui/<area>/` and is imported as `@/ui/<area>`; its
other files are private. Add or change UI areas in a dedicated PR rather than inside a tool-only PR.
Check `src/ui/` and [SHELLS.md](./SHELLS.md#ui-areas) before building a private copy: for example, a
PDF tool that shows, selects or moves pages builds on `@/ui/pdf-pages` (like
`pdf/pdf-page-organizer`, `pdf/reorder-pdf-pages` and `pdf/delete-pdf-pages`), and one that places,
drags or draws boxes on a page builds on `@/ui/pdf-stage` (like `pdf/sign-pdf` and `pdf/redact-pdf`).

## Strings

**Every word the running tool shows comes from its `strings.ts`.** This is what makes it possible
to translate the whole site later without editing every tool again. Lint enforces it.

```ts
// strings.ts
import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/split-pdf', {
  splitLabel: 'Split',
  everyPage: 'Every page',
  notARange: (text: string) => `“${text}” is not a page range.`,
  pages: (count: number) => pluralize(count, 'page'),
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
});
```

```ts
import { s } from './strings';

field.segmented(s.splitLabel, { all: s.everyPage }, 'all');
throw new ToolError(s.notARange(part));
progress(done / total, s.pageOf(done, total));
```

- The namespace is your tool's id. One table per tool, in `strings.ts`, exported as `s`.
- **A sentence with a number or a name in it is a function**, so another language can put the
  words in its own order. Never build a sentence by gluing pieces together in the component:
  `` `${s.page} ${n} ${s.of} ${total}` `` cannot be translated; `s.pageOf(n, total)` can.
- Plurals: `pluralize(count, 'file')` from `@/lib/format`, or `plural(count, { one, other })` from
  `@/lib/strings` when the forms are irregular. Both inside `strings.ts`, never in the component.
- Sample input, placeholders, units, the column headings of a table, the alternative text of a
  preview: all strings.
- Page copy (title, description, intro, FAQ…) stays in `meta.ts`. That file is the other half of
  the tool's words, and it is already one object of plain data per route.
- **What is not a string:** output that is code rather than language (CSS, SQL, a file name, a
  storage key). Mark it with the `code` tag so lint knows: `` code`background: ${value};` ``.
  Names of formats and standards written in capitals (`PNG`, `UTF-8`) are left alone.
- The rule works from where a string sits and how it reads; it cannot be perfect. When it flags
  something that truly is not language, use `code`, or an `eslint-disable-next-line` with the
  reason. A single lowercase word kept in a list or passed as an argument (`[60, 'minute']`)
  slips past it: the rule is a net, the habit is yours.

Shared code keeps its words in one catalogue, `src/strings/` (shells, the component kit, the site
chrome). Tools do not import it, and do not need to: a shell's own labels come with the shell.

## Choosing a shell

Pick the shell that matches how the tool is used. Full props and examples are in
[SHELLS.md](./SHELLS.md).

| The tool…                                           | Shell                                      | Exemplars                                                                                  |
| --------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| turns text into text, live                          | `TextTransformShell`                       | `code/json-formatter`, `code/base64`, `data/csv-json-converter`, `text/case-converter`     |
| takes files and produces files                      | `FileConverterShell`                       | `image/image-resizer`, `pdf/split-pdf`, `pdf/pdf-to-images`, `files/zip-extractor`         |
| combines several files into one result              | `FileConverterShell` with `mode="combine"` | `pdf/merge-pdf`, `files/zip-maker`                                                         |
| makes values from options, on demand, maybe in bulk | `GeneratorShell`                           | `code/uuid-generator`, `security/password-generator`                                       |
| turns a form into figures, shareable as a link      | `CalculatorShell`                          | `calc/unit-converter`, `business/loan-calculator`, `design/color-converter`                |
| examines text or a file and reports on it           | `InspectorShell`                           | `code/jwt-decoder`, `code/regex-tester`, `security/hash-generator`, `image/image-to-text`  |
| has a live visual preview with controls and export  | `VisualShell`                              | `social/qr-code-generator`, `social/social-image-resizer`, `design/css-gradient-generator` |
| fits none of these (two inputs, an unusual layout)  | compose from `@/ui`                        | `text/text-diff`                                                                           |

Use a shell whenever one fits, even loosely. Shells give every tool the same keyboard behaviour,
loading, empty and error states, live regions, mobile layout, theming, input limits and preset
support, all already tested in four browsers. A custom layout has to earn all of that itself.

Options are declared as data with `field.*` from `@/lib/fields`. The shell renders the controls,
infers the option types, and (for calculators and visual tools) mirrors the values into the URL
hash so the state is shareable. Use `when` to show a field only in some modes:

```ts
quality: field.slider(s.quality, 80, { min: 1, max: 100 }, { when: (v) => v.format !== 'png' }),
```

## Heavy libraries

The home page must stay light with 850 tools, so a library is only ever downloaded by the tool that
uses it, at the moment it is needed.

- **Never** import a heavy library at the top of `Tool.tsx` or of a module it imports eagerly.
- In `logic.ts` or an engine, import inside the async function:
  `const { default: Papa } = await import('papaparse');`
- To share one load between calls, wrap it: `const loadX = lazyLib(() => import('x'));` (from
  `@/lib/lazy`). See `security/password-generator/strength.ts`.
- Small libraries used synchronously during render (for example `culori` in a calculator) may be
  imported normally in `logic.ts`: the whole tool is already its own lazy chunk.

The libraries in [DEPENDENCIES.md](./DEPENDENCIES.md) are already installed. **Do not add
dependencies in a tool branch**; see [When the kit is not enough](#when-the-kit-is-not-enough).

This is enforced twice. `pnpm weight`, the last step of `pnpm check`, measures the JavaScript your
tool's page names in the build and fails when the tool's own share is over budget (42 KB gzipped,
on top of the code every page shares; the exact figures are in `page-weight.config.json`). The
table it prints shows your page. If it is over, something heavy is being imported at the top of a
file: move the import inside the function that needs it. `pnpm e2e` then opens your page in a
browser and counts every script it fetched before anyone touched it, against the same budget. A
lazy import that runs as soon as the page mounts (in an effect, or to compute the output shown on
load) counts there, so load heavy code on an action, not on arrival. Do not edit the budget.

**Never import a module only for what it does when it loads** (`import './setup';`). The project
is declared free of such side effects so that a page carries only the shells and components it
uses; a module imported that way would be dropped from the build without a word. A test fails if
one appears.

### Self-hosted engines (wasm)

Five wasm engines ship with the site and are served from its own origin. Always load them through
their helpers, never directly (lint enforces this; for LAME and libheif, which are LGPL, a test and
the build do too):

| Engine                             | Helper                   | Exemplar                            |
| ---------------------------------- | ------------------------ | ----------------------------------- |
| pdf.js (render, text)              | `@/lib/vendor/pdfjs`     | `pdf/pdf-to-images`                 |
| Tesseract (OCR, English)           | `@/lib/vendor/tesseract` | `image/image-to-text`               |
| qpdf (PDF encryption, permissions) | `@/lib/vendor/qpdf`      | `pdf/protect-pdf`, `pdf/unlock-pdf` |
| LAME (MP3 encoding)                | `@/lib/vendor/mp3`       | `media/audio-to-mp3`                |
| libheif (HEIF and HEIC decoding)   | `@/lib/vendor/heif`      | `image/heic-to-jpg`                 |

Use `pdf-lib` (a normal library) to _write_ PDFs and pdf.js to _read or render_ them.

Set `flags.heavy` in `meta.ts` for any tool that downloads more than about 1 MB on first use, and
report loading through the shell's `progress(fraction, label)` so the wait is explained.

The site is not cross-origin isolated (it sends no `Cross-Origin-Embedder-Policy`), so
`SharedArrayBuffer` is not available. Write code that works without it.

## Data and binary assets

A tool folder holds source code and nothing else.

| What you need                                                                       | Where it goes                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Data that is text**: a word list, a lookup table, Unicode names, sample documents | A `.ts` or `.json` module in your folder, loaded with `await import('./words')` inside the function that needs it. It becomes a chunk of its own, is downloaded on first use and is saved for offline use automatically. Split large data by what a single use needs.                 |
| **Binary files**: fonts, models, wasm, dictionaries in a binary format, images      | Not in a tool folder, and not in `public/`. They are shared by nature (a font serves fifty tools) and ship once, from `public/vendor/<name>/`, through `scripts/copy-vendor.mjs` with a loader in `@/lib/vendor/` and an offline rule. Open an issue or separate PR to add a new one. |
| **A sample file** for a file tool                                                   | Build it in code if it is small (the tests build PNGs, PDFs, WAVs and zips in memory). Otherwise the tool has no sample.                                                                                                                                                              |

Do not reference a file with `new URL('./x.ttf', import.meta.url)` from a tool, and do not paste a
binary into a source file as Base64 to get around this. Fonts in particular: a PDF tool that writes
text other than Western European needs an embedded Unicode font (see DEPENDENCIES.md, pdf-lib);
that font comes from the shared font helper, not from your folder.

## Offline

Every tool works offline once its page has been opened; you do not write any code for it. When a
page is opened, a service worker saves the page and every chunk the tool can load, including
libraries you import on first use and your workers. On the next visit with no connection the tool
loads and runs from those copies. The tool page shows "Available offline" when that is true.

What this asks of a tool is only what the rules above already ask:

- Load code with `await import('…')` and engines through `@/lib/vendor`. That is how the build
  knows what your tool needs. Anything fetched some other way would not be saved.
- Engines (pdf.js, Tesseract, qpdf, LAME, libheif) are large, so they are saved the first time a tool _runs_
  them, not when its page is opened. Until then the page says "Offline after first run". Do not
  promise more than that in `meta.ts`: "works offline" is true for an engine tool only after one
  run online, and your copy should not claim otherwise.

`pnpm e2e:offline` opens every tool, cuts the connection, reloads, and requires the tool to mount
with nothing failing. Your tool is included automatically; `pnpm e2e:tool` runs it for yours alone.

## Web Workers

**Main thread or worker?** Anything that could block the page for more than about 50 ms belongs in
a worker, and so does anything whose time depends on input you do not control. In practice: hashing
or parsing more than about a megabyte, running a person's regular expression, comparing two texts,
opening a PDF with `pdf-lib` (its parser is synchronous: on the main thread the Cancel button
cannot even be clicked), any pixel loop over a photo. The quality bar says long work is cancellable
and reports progress; on the main thread it can do neither. (`text/text-diff` and the PDF exemplars
still do part of their work on the main thread; that is a known debt, not a pattern to copy.)

```ts
// thing.worker.ts
import { exposeWorker } from '@/lib/worker';
import { heavyThing } from './logic';

const api = { heavyThing };
export type ThingWorkerApi = typeof api;
exposeWorker(api);
```

```ts
// Tool.tsx
import { createWorkerClient, workerCallback } from '@/lib/worker';
import type { ThingWorkerApi } from './thing.worker';

const worker = createWorkerClient<ThingWorkerApi>(
  () => new Worker(new URL('./thing.worker.ts', import.meta.url), { type: 'module' }),
);

const result = await worker.run((api) => api.heavyThing(input), signal);
```

- Write the `new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })` expression
  out literally, exactly like that. The bundler finds worker files by this pattern.
- `worker.run(call, signal)` makes the call cancellable: aborting the signal terminates the worker
  and the next call starts a fresh one. This is the only way to stop a runaway computation.
- Pass callbacks (such as progress) wrapped in `workerCallback(...)`.
- A `ToolError` thrown in a worker keeps its message but loses its `detail`. Validate input on the
  main thread first when the detail matters (see `code/regex-tester`).
- Results are copied back unless you hand them over: return large byte arrays with `transfer()`.
- Set `flags.needsWorker` in `meta.ts`.

Exemplars: `security/hash-generator` (chunked file hashing with progress), `code/regex-tester`
(time limit on untrusted patterns).

## Privacy and security rules

These are not negotiable, and most are enforced by lint, by the content security policy, or by the
smoke test. Three of them have one sanctioned exception each, declared with a flag
([Flags](#flags)); without the flag the rule applies in full.

- **No network requests.** No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, WebRTC,
  `WebTransport`, `sendBeacon`, no remote images, fonts, scripts or APIs. Lint refuses those APIs
  by name, the CSP blocks every origin but the site's own (WebRTC aside, which is why lint refuses
  it), the smoke test fails on any off-site request while a page loads, and the tool tests
  (`e2e/tools.spec.ts`, every `tool.e2e.ts`) fail on one while a tool works. _Exception:_ a tool whose purpose is to send a request the
  person writes (`flags.network`), through the platform's helper only.
- **Never render untrusted HTML directly.** `dangerouslySetInnerHTML` is banned. To display HTML
  that came from user input (rendered Markdown, a pasted document, an SVG), use `<SafeHtml>` from
  `@/ui`, which sanitises with DOMPurify. Never open user HTML or SVG as a `blob:` page: it would
  run with this site's origin.
- **Never evaluate user input.** No `eval`, `new Function`, or string timers. For expression
  calculators use a parser such as `mathjs`. _Exception:_ a tool whose purpose is to run the
  person's code (`flags.sandbox`), inside the platform's isolated frame only.
- **Do not persist user content.** Files and text live in memory for the life of the tab. Only
  small preferences may be stored, with `useStoredState('<category>/<slug>:<name>', default)`.
  _Exception:_ a tool whose purpose is to keep the person's work (`flags.persists`), in the
  platform's document store only.
- **Mind what goes in the URL.** `CalculatorShell` and `VisualShell` put their fields in the URL
  hash by default. For anything sensitive (a Wi-Fi password in a QR code, a secret key) pass
  `persist="none"`.
- Use `crypto.getRandomValues` for anything that must be unpredictable, with rejection sampling to
  avoid modulo bias (see `security/password-generator/logic.ts`). Never `Math.random` for secrets.
- Validate before allocating: cap sizes that come from inside user input (canvas dimensions,
  counts, uncompressed archive sizes), and declare `limits` for the input itself.

## Accessibility

The target is WCAG 2.2 AA. The shells and `@/ui` controls already meet it; keep it that way in
anything you add.

- Every control has a visible label, or an accessible name via the component's `label` prop.
  `IconButton` requires `label`.
- Everything works with the keyboard alone. Do not attach click handlers to non-interactive
  elements; use `Button`.
- Never signal state with color alone: pair it with text or an icon.
- Announce results that appear without a page change. `Readout` summaries and `Notice role="status"`
  do this while they stay on screen; errors use `role="alert"` (via `ErrorNotice`). A live region
  inserted already filled is often not read, so a custom layout that swaps a result in for an empty
  or error state shows the summary with `<ReadoutStatus summary={…} />`, rendered in every state,
  and gives `Readout` the rest of the result (the shells do this for you).
- Give canvases and visual previews a text alternative (`alt` on `VisualShell`, `role="img"` with
  `aria-label` elsewhere).
- Use only the semantic color tokens (`bg-surface`, `text-ink-soft`, `border-line`, `text-danger`…).
  Tailwind's default palette is switched off, so `bg-gray-100` does not exist. Tokens are correct in
  both themes with no `dark:` variants. A color that is _data_ (a swatch, a gradient preview) goes
  in an inline `style`.
- Lay out for 360 px wide screens first. The smoke test fails if the page scrolls sideways.

The smoke test runs an automated accessibility scan on your tool's page in both themes. It catches
missing labels, bad contrast and broken ARIA, but not everything: tab through your tool once.

## Safari and Firefox

Every tool page is tested in Chromium, in WebKit (the engine of Safari, at desktop size and as an
iPhone) and in Firefox. Most people who use a phone to open a tool use Safari, so "works in Chrome"
is not "works". What differs in practice:

- **Detect, then say so.** When a browser lacks something your tool cannot work without, check for
  it before starting and throw a `ToolError` that names what is missing and what the person can do
  ("This browser cannot save AVIF images. Choose JPEG or PNG."). A blank preview, an endless
  spinner or "Something went wrong" is a bug. The test for that browser then asserts your message;
  it is never skipped.
- **Check for a feature, never for a browser.** `'showSaveFilePicker' in window`,
  `typeof OffscreenCanvas === 'function'`, `canvas.toBlob` returning the type you asked for. Never
  read the user agent.
- **Canvas is smaller on iPhones.** iOS Safari caps a canvas at about 16.7 million pixels in all
  (4096 × 4096) and hands back a blank one beyond that, with no error. `renderScaled` from
  `@/lib/files` refuses only what no browser at all can draw (16,384 pixels a side), so when your
  tool chooses the size (a DPI, a scale factor), keep to the smaller figure where you can and never
  assume that a canvas which was created can be drawn on.
- **Encoders differ.** Safari's engine cannot write WebP from a canvas: `canvas.toBlob(…,
'image/webp')` quietly hands back a PNG instead. Which browsers write AVIF varies too.
  `canvasToBlob` from `@/lib/files` checks the type that came back and throws a `ToolError` naming
  the format ("This browser cannot save WEBP images."); use it, never `toBlob`. If your tool offers
  a choice of formats, narrow it with `useWritableFormat` from `@/ui/image-formats`, which offers
  only what this browser writes, starts from the best of it and says what it left out.
- **Phones decode large photos smaller.** Chrome on Android hands back fewer pixels than a very
  large photo holds. `decodeImage` from `@/engines/image-canvas` refuses such a decode unless you
  pass `allowReduced`; then work sizes out from `reducedFrom` and call `assertDecodedCovers`.
- **Decoders differ.** HEIC opens in Safari only; TIFF in Safari only; AVIF and WebP everywhere
  current. `decodeImage` from `@/lib/files` throws a `ToolError` for what the browser cannot read.
- **The clipboard is stricter.** Safari and Firefox allow writing to the clipboard only directly
  inside a click or key handler, before any `await`; and Firefox does not let a page read the
  clipboard at all without a prompt. Use `CopyButton`, `copyText` and `readClipboardText`, which
  already report failure instead of throwing, and never make a feature depend on reading it.
- **Regular expressions.** Lookbehind (`(?<=…)`) needs Safari 16.4; the `v` flag needs 17. In a
  tool's own code prefer patterns that do not need them. A pattern the _person_ writes is theirs:
  report the browser's own error. Engines also differ on a runaway match: Chromium and Firefox
  keep going until something stops them, while Safari's gives up by itself and reports no match.
  Run a pattern you did not write in a worker with a time limit, and expect either outcome.
- **Dates.** `new Date('2026-01-05 10:00')` (a space, no `T`) is `Invalid Date` in Safari. Parse
  dates yourself or with `date-fns`; never hand a loosely formatted string to `Date`.
- **Files.** A file dropped from some apps arrives with no MIME type, more often on iOS. Declare
  `accepts` and let the shell match by extension as well. `showOpenFilePicker`,
  `showSaveFilePicker` and folder access exist in Chromium only: the shells do not use them, and a
  tool that does must work without.
- **Downloads.** On iOS a download opens in a preview sheet rather than saving silently, and
  several in a row are blocked. Firefox saves a file it can display (WebP, AVIF, SVG) and then
  opens it in a new tab. Offer one download (the shells zip several files into one) and never
  trigger a download that the person did not ask for with a tap. In a test, read what was saved
  with `savedFile` from `@e2e/support`, which copes with both behaviours.
- **Workers and wasm** work in all three. `SharedArrayBuffer` needs cross-origin isolation, which
  the site does not have, so multi-threaded wasm is out; report progress for long wasm work.
- **Layout.** Test at 390 px wide with touch: no hover-only controls, tap targets at least 24 px,
  inputs with 16 px text (smaller makes iOS zoom the page; the kit's controls already do this).

`pnpm e2e:tool <category>/<slug>` runs your page in all of them. First time on a machine:
`pnpm e2e:install`.

## Testing

| Command                                     | What it does                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm test:tool <category>/<slug>`          | Your tool's unit tests (its host's, for a preset), the tests of every engine it imports, and the validation of every `meta.ts`.                              |
| `pnpm e2e:tool <category>/<slug>`           | Builds, then your page: smoke test in five browser projects, reload offline, your `tool.e2e.ts`. `--no-build` reuses `out/`; `--chromium` keeps to Chromium. |
| `pnpm test`                                 | All unit tests.                                                                                                                                              |
| `pnpm check`                                | Lint and format check, typecheck, licence gate, unit tests, production build, page weight. The gate.                                                         |
| `pnpm e2e`                                  | Builds, then the whole default suite in Chromium.                                                                                                            |
| `pnpm e2e:only`                             | Same, reusing the last build.                                                                                                                                |
| `pnpm e2e:browsers`                         | Reusing the last build: every route and tool test in WebKit (desktop, iPhone) and Firefox.                                                                   |
| `pnpm e2e:offline`                          | Reusing the last build: every tool route reloads and mounts with no connection.                                                                              |
| `pnpm weight`                               | Reusing the last build: the page-weight table and budgets (part of `pnpm check`).                                                                            |
| `pnpm guard:tool-branch --allow <category>` | Fails if the branch touches anything outside its tool folders.                                                                                               |

Your tool is picked up by `e2e/smoke.spec.ts` automatically. In every browser project it loads the
page and fails on: a load error, any console error, any failed or off-site request, sideways
scrolling, or a serious accessibility violation.

Before calling a tool done, also **use it in a real browser**: `pnpm build && pnpm serve`, open
`http://localhost:4173/<category>/<slug>/`, and try it with real inputs, including a bad one, one at
the declared limit and one over it, in both themes and at phone width. For file tools use genuine
files.

## Definition of done

- [ ] The route is the right kind: a preset when an existing host tool already does the work, shared
      logic in an engine.
- [ ] The folder has the right files and the tool works end to end in a real browser.
- [ ] `logic.ts` is pure and its tests cover options, edge cases, hostile input and every error
      message.
- [ ] Expected failures throw `ToolError` with a helpful message; nothing fails silently.
- [ ] Every word the tool shows is in `strings.ts`; sentences with values are functions.
- [ ] `meta.ts` has real copy: no `TODO`, no site name, accurate claims, useful keywords, a
      description of 100 to 160 characters and a page title of 30 to 65.
- [ ] `accepts`, `produces` and `limits` say what the tool really takes, makes and can handle, and
      the FAQ agrees with the limits. Drop a matching file on the home page: the tool is offered,
      and choosing it opens the tool with the file loaded.
- [ ] `flags` are set truthfully, and what each one obliges is done.
- [ ] Empty, loading and error states all look right (the shells handle most of this).
- [ ] A realistic `sample` is provided wherever the shell supports one.
- [ ] Heavy libraries are imported lazily; long work runs in a worker, reports progress and can be
      cancelled.
- [ ] No network requests, no stored user content, no raw HTML rendering, no `eval` (or the flag
      for the one exception, with its obligations met).
- [ ] Works by keyboard, in light and dark themes, at 360 px and at desktop width, in Chromium,
      Safari's engine and Firefox; a missing browser feature is reported in words.
- [ ] The folder is `category/slug`, and every `related` id points to a real tool id.
- [ ] `pnpm test:tool` and `pnpm e2e:tool` pass for your tools.
- [ ] `pnpm check` passes, including the page-weight budget at its end.
- [ ] `pnpm guard:tool-branch --allow <category>` passes: nothing outside your tool folders (and
      any engines named with `--engine`) changed.

## When the kit is not enough

Sometimes a tool needs something the foundation does not have: a library that is not installed, a
shell option that does not exist, a field type, a file kind, a font, a bug fix in shared code.

Keep tool pull requests scoped to the tool folder so they stay easy to review and merge cleanly.
Instead:

1. Check that it is not already there: an engine in `src/engines/`, an area in `src/ui/`, a helper
   in `@/lib`.
2. If the missing piece is logic that more than one tool needs, propose an engine
   ([Engines](#engines)).
3. Otherwise work around it inside your folder if that is reasonable (a private helper module, a
   custom layout composed from `@/ui`).
4. Otherwise open a separate issue or pull request describing what is missing and why, so shared
   changes land cleanly before the tool PR.

Do not copy another tool's code into yours, and do not copy an engine. Two copies of a parser are
two parsers within a month.

For a missing library, the report needs the package's licence as well as its name: every
dependency has to pass a licence gate before it can be installed. See
[Requesting a new dependency](./DEPENDENCIES.md#requesting-a-new-dependency). Never copy in code,
fonts, icons or data from anywhere else: third-party material comes in through `package.json` or
not at all.

## Common mistakes

- **Building a tool that should have been a preset**, or copying a function that should have been
  an engine. Check existing tools and `src/engines/` first.
- **Text written into the component.** Lint stops most of it; the fragments it misses are yours to
  catch.
- **A sentence assembled from pieces.** One string function per sentence.
- **Fields defined inside the component.** They must be a module-level constant, or state resets
  on every render.
- **Heavy import at the top of the file.** Check with `pnpm weight`: your tool's page should not
  pull the library until it is used.
- **Doing real work in `Tool.tsx`.** If it can be wrong, it belongs in `logic.ts` with a test.
- **No limits, or limits the tool cannot meet.** Try a file at the declared maximum on a laptop.
- **Trusting float arithmetic for display.** Round deliberately; `0.1 + 0.2` should print `0.3`.
- **Counting characters with `.length`.** Use `charCount` from `@/lib/text`; emoji and accents are
  more than one code unit.
- **Forgetting cancellation.** Long work must stop when `signal` aborts: call
  `signal.throwIfAborted()` between steps, or use `worker.run(call, signal)`.
- **Ignoring the abort when a library loads.** Check the signal again after `await import(...)`.
- **Building a record with `record[key] = value` from keys the input supplies.** A column called
  `__proto__` disappears. Use `Object.defineProperty`, a `Map`, or `Object.create(null)`.
- **Testing in one browser.** `pnpm e2e:tool` runs five projects; read all five results.
- **Claims in copy that the code does not keep.** If the FAQ says "no size limit", there must not
  be one.
