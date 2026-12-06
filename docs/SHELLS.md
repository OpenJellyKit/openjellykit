# Shells and UI kit reference

Everything a tool's UI is built from. Import shells from `@/shells`, components and hooks from
`@/ui`, shared engines from `@/engines/<family>`, and framework-free helpers from `@/lib/*`.

The source is the final authority and is fully typed: every prop below has a doc comment that your
editor will show. Read the exemplar named with each shell before writing your own.

- [What every shell does for you](#what-every-shell-does-for-you)
- [Fields](#fields): declaring options
- Shells: [TextTransformShell](#texttransformshell) · [FileConverterShell](#fileconvertershell) ·
  [GeneratorShell](#generatorshell) · [CalculatorShell](#calculatorshell) ·
  [InspectorShell](#inspectorshell) · [VisualShell](#visualshell)
- [Custom layouts](#custom-layouts)
- [Readout](#readout): structured results
- [UI components](#ui-components) · [UI areas](#ui-areas) · [Hooks](#hooks) ·
  [Library helpers](#library-helpers)
- [Design tokens](#design-tokens) · [Motion](#motion)

Examples below take their words from the tool's `strings.ts` as `s.<key>`, as every tool must
(see "Strings" in [ADDING_A_TOOL.md](./ADDING_A_TOOL.md)).

## What every shell does for you

Beyond its layout, each of the six shells does four things the same way. A custom layout has to do
them itself ([Custom layouts](#custom-layouts)).

| It…                                                          | From                                      | So you…                                                                                                     |
| ------------------------------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| starts its options from a preset's values on a preset route  | `preset.values` in the preset's `meta.ts` | write nothing: any tool built on a shell can be the host of a preset                                        |
| accepts starting values from the tool                        | the `initialValues` prop                  | pass `initialValues={{ format: 'png' }}` when the tool wants a starting point other than the field defaults |
| offers the file types the tool declares, and its file counts | `accepts` in `meta.ts`                    | leave out `accept`, `multiple` and `minFiles` unless you need to narrow them                                |
| refuses input over the tool's limits, with a message         | `limits` in `meta.ts`                     | declare `limits`; never read a file to find out it is too large                                             |

**Starting values**, weakest first: each field's default, then `initialValues`, then the preset's
values on a preset route, then (for shells that keep state in the address) what the address holds.
"Reset" returns to the first three; the address holds only what differs from them, so a link
reopens the same route in the same state.

**The result bar.** Every shell ends in the same bar: what was made, then Save, Copy, Share and
Print as far as the result allows, in that order, with one filled button. Each shell section says
what its result is; [ResultBar](#resultbar) says what the bar does with it. A tool may word the
bar's headline itself where it can say more than a count (`headline` on each shell).

**Keys.** Ctrl or Command with Enter runs a tool that has a run button (`FileConverterShell`,
`GeneratorShell`); Ctrl or Command with S saves the result wherever the bar has something to save.
Both are named in the buttons' tooltips on devices that are likely to have a keyboard, and neither
is taken where it means something else (see `useRunShortcut` under [Hooks](#hooks)).

**Under a finger.** Every button, icon button and form control in the kit is at least 44 px on a
touch screen and on a narrow one, whatever its drawn size with a mouse. Do not undo that with a
fixed `size-*` or `h-*` of your own.

**Limits** are applied to every way input arrives: typed, pasted, dropped, picked from a file
dialog, loaded as a sample, swapped from the output. Text over `maxTextBytes` never reaches your
`transform` or `inspect`; a file over `maxInputBytes`, beyond `maxFiles` or past `maxTotalBytes`
never reaches `convert`, `combine`, `inspect` or `draw`, and is not read. The person sees which
file and why. A file at or over `warnBytes` is taken, with a warning: in a notice above the queue
in `FileConverterShell`, and in one that stays while that file is the input in the other shells
that take files.

## Fields

`@/lib/fields`. Options are declared once, as data, in the tool's `options.ts`. Shells render the
controls, infer the types, handle reset, and can mirror values into the URL hash.

```ts
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  format: field.select(s.saveAs, { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }, 'png'),
  quality: field.slider(
    s.quality,
    80,
    { min: 1, max: 100, step: 1, unit: '%' },
    { when: (v) => v.format !== 'png' },
  ),
  width: field.number(s.width, 1600, { min: 1, max: 16384, step: 1, unit: 'px' }),
  urlSafe: field.toggle(s.urlSafe, false, { help: s.urlSafeHelp }),
  pattern: field.text(s.pattern, '', { mono: true, placeholder: '\\d+' }),
  notes: field.text(s.notes, '', { multiline: true, maxLength: 500 }),
  tint: field.color(s.color, '#0b7c78'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
// { mode: 'encode' | 'decode'; format: 'png' | 'jpeg' | 'webp'; quality: number; width: number;
//   urlSafe: boolean; pattern: string; notes: string; tint: string }
```

A choice of image formats is not offered as it is declared: Safari cannot write WebP and most
browsers cannot write AVIF. Pass it through `useWritableFormat` from `@/ui/image-formats` (see "UI
areas"), which keeps only what this browser writes.

| Builder                                                                                       | Value     | Control                                   |
| --------------------------------------------------------------------------------------------- | --------- | ----------------------------------------- |
| `field.toggle(label, default?, extra?)`                                                       | `boolean` | Switch                                    |
| `field.select(label, options, default, extra?)`                                               | union     | Dropdown. `options` maps value to label.  |
| `field.segmented(label, options, default, extra?)`                                            | union     | Button row. Best for 2 to 4 short labels. |
| `field.number(label, default, { min, max, step, unit, …extra })`                              | `number`  | Numeric input with arrow-key stepping     |
| `field.slider(label, default, { min, max, step, unit }, extra?)`                              | `number`  | Range slider with value readout           |
| `field.text(label, default?, { placeholder, multiline, mono, maxLength, inputMode, …extra })` | `string`  | Input or textarea                         |
| `field.color(label, default, extra?)`                                                         | `string`  | Color picker plus `#rrggbb` input         |

`extra` is `{ help?: string; when?: (values) => boolean }`. `help` is one short sentence under the
control. `when` hides the field unless it returns true; use it for options that only apply in some
modes. Fields are static, so a control whose _choices_ depend on another field is modelled as one
field per case, each with a `when` (see `calc/unit-converter/Tool.tsx`).

**Define fields at module level**, never inside a component, and in `options.ts` if anything is or
may become a preset of the tool. A field's _values_ (`'encode'`, `'png'`) are part of the tool's
interface: presets and shared links name them, so do not rename them casually.

A choice this browser cannot honour stays in the menu, marked and disabled, rather than failing
once chosen: map the module-level field to a copy whose option has `disabled: true` and a label
that says why (`select` and `segmented` options both take it). Keys and values stay the same, so
the shell keeps its state. `image/image-converter` (`fieldsFor` in its `logic.ts`) does this for
the formats the canvas cannot write.

Helpers for code that manages values itself: `defaultValues(fields)`,
`startingValues(fields, initial)` (defaults overridden by `initial`, forced into each field's type
and range), `serializeValues(fields, values, base?)` and `parseValues(fields, params, base?)` (URL
parameters holding only what differs from `base`).

## TextTransformShell

Text in, text out, live. Exemplars: `code/json-formatter`, `code/base64`,
`data/csv-json-converter`, `text/case-converter`.

Provides: two panes, debounced live output, the options bar, sample input, paste, open a file, drop
a file, clear, swap, character/byte/line counts, the text limit, error display, and under the output
the [result bar](#resultbar): Save, Copy, and Share where the browser has a share sheet. The input
pane's icons (sample, paste, open, clear) carry their word at 1024 px and wider.

```tsx
<TextTransformShell
  fields={fields}
  sample={s.sample}
  input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
  output={{
    label: s.resultLabel,
    filename: (o) => (o.indent === 'min' ? 'min.json' : 'formatted.json'),
    mime: 'application/json',
  }}
  swap={(o) => ({ mode: o.mode === 'encode' ? 'decode' : 'encode' })}
  transform={(input, options, signal) => convert(input, options)}
/>
```

| Prop            | Notes                                                                                                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `transform`     | `(input, options, signal) => string \| { output, notice? }`, sync or async. Throw `ToolError` to show a message instead of output. Stale async results are discarded for you.                                  |
| `fields`        | Optional options.                                                                                                                                                                                              |
| `initialValues` | Starting values for the options, instead of their defaults.                                                                                                                                                    |
| `sample`        | Text for the "Load sample" button. Provide one.                                                                                                                                                                |
| `input`         | `{ label, placeholder, accept, prose }`. `accept` narrows the files the "Open a file" button offers; left out, it is what `accepts` in `meta.ts` declares. `prose` uses a proportional font with spellcheck.   |
| `output`        | `{ label, filename, mime, prose, headline }`. `filename` may be a function of the options. `headline` is what the result bar says was done ("Decoded"), a string or a function of the options; default "Done". |
| `swap`          | Enables the swap button for reversible tools. Returns the option changes to apply once the output has become the input.                                                                                        |
| `runOnEmpty`    | Call `transform` for empty input too. Default false (empty in, empty out).                                                                                                                                     |
| `delayMs`       | Debounce. Default 120.                                                                                                                                                                                         |

Return `{ output, notice: { tone, text } }` to show a remark under the panes ("3 rows converted",
"shown as hexadecimal because it is not text").

Text is limited to `limits.maxTextBytes` (5 MiB unless the tool declares another figure; never more
than 32 MiB, which is what a text area can usefully hold). A tool for larger text files is a file
tool: use `FileConverterShell`.

## FileConverterShell

Files in, files out. Exemplars: `image/image-resizer`, `image/image-compressor`, `pdf/split-pdf`,
`pdf/pdf-to-images`, `files/zip-extractor`, `media/audio-trimmer`; and with `mode="combine"`,
`pdf/merge-pdf` and `files/zip-maker`.

Provides: drag and drop, paste, a keyboard-operable file picker, type filtering with a message for
skipped files, size and count limits with a message for each file turned away, the queue with
per-file status and progress, cancel, a "Save" with its word on each finished file, an expandable
list when one input yields several outputs, reordering in combine mode, thumbnails, file names that
are shortened in the middle and open when pressed, screen-reader announcements, and the
[result bar](#resultbar): what was made and how sizes changed, "Save" or "Save all as ZIP", Copy for
a single picture, Share where the browser can share the files, and the run button once more.

The run button is in one place through a job. Before a run it stands alone. While the work runs the
result bar takes its place with progress and Cancel; afterwards the bar holds Save, with the run
button beside it as "<action> again". If an option changes after a run, or a file is added, the bar
says the result is from before and running again becomes the filled button.

A percentage is shown only when each file came out in its own format, one for one (compress,
resize). After a conversion both sizes are given without one; after a split or an extraction, only
how many files were made and their size.

```tsx
// One output (or several) per input file. The file types come from meta.ts.
<FileConverterShell
  fields={fields}
  thumbnails
  actionLabel={s.resizeImages}
  zipName="resized-images.zip"
  dropTitle={s.dropImagesHere}
  describe={async (file) => s.dimensions(width, height)}
  convert={async (file, options, { signal, progress }) => {
    progress(0.2, s.decoding);
    signal.throwIfAborted();
    return { name: 'out.png', blob };          // or an array of { name, blob }
  }}
/>

// All inputs into one result. minFiles comes from accepts.minFiles in meta.ts.
<FileConverterShell
  mode="combine"
  actionLabel={s.mergePdfs}
  combine={async (files, options, { signal, progress }) => ({ name: 'merged.pdf', blob })}
/>
```

| Prop                                              | Notes                                                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `convert` / `combine`                             | The work. Receive `{ signal, progress }`. Return `OutputFile` or `OutputFile[]`.                                                                                   |
| `mode`                                            | `'each'` (default) or `'combine'`.                                                                                                                                 |
| `fields`, `initialValues`                         | Options, and starting values for them.                                                                                                                             |
| `accept`                                          | Leave out: the shell offers what `accepts.kinds` in `meta.ts` declares (MIME types and extensions; some systems report no type). Pass it only to narrow that list. |
| `multiple`                                        | Each mode only. Default true, or false when `meta.ts` says `accepts.maxFiles: 1`.                                                                                  |
| `autoRun`                                         | Each mode only. Start as soon as files are added. Use when there are no options.                                                                                   |
| `minFiles`                                        | Combine mode only. Default: `accepts.minFiles` from `meta.ts`, or 1. Disables the action until enough files are added.                                             |
| `describe`                                        | Async per-file detail shown next to the size: page count, dimensions, duration.                                                                                    |
| `thumbnails`                                      | Show image previews of inputs and outputs.                                                                                                                         |
| `actionLabel`, `zipName`, `dropTitle`, `dropHint` | Wording.                                                                                                                                                           |
| `headline`                                        | What the result bar says was made, when the tool can say it better than a count of files. See below.                                                               |

**A headline of the tool's own.** `headline` is called once a run has finished whole, with
`{ inputs, outputs, options }`. Return a sentence, or `{ headline, detail }` for the sentence and
the rest of it set apart; return nothing to keep the shell's words. Leave `detail` out and the
shell's account of the sizes stays ("5.2 MB → 3.43 MB, 34% smaller"). A run that stopped early or
lost a file is always reported by the shell.

```tsx
// pdf/merge-pdf: "Merged 2 files into one PDF · 21 pages"
headline={({ inputs }) => ({ headline: s.merged(inputs.length), detail: s.pageCount(total) })}
// image/image-compressor: "2 images compressed · 5.2 MB → 3.43 MB, 34% smaller"
headline={({ outputs }) => s.compressed(outputs.length)}
```

Ctrl or Command with Enter presses the run button from anywhere in the tool.

`progress(fraction, label?)`: `fraction` is 0 to 1, or `null` for an indeterminate bar. The label
replaces the status text: `progress(null, s.loadingEngine)`, `progress(0.4, s.pageOf(4, 10))`.

Output names with folders (`docs/guide.md`) are kept inside the ZIP of all files and reduced to the
last segment for single downloads and for sharing.

Files are checked against `limits` when they are added, counting what is already in the queue: a
file over `maxInputBytes`, more than `maxFiles`, or a set over `maxTotalBytes` is left out and
named in a notice above the queue; a file at or over `warnBytes` is added with a warning.

## GeneratorShell

Options in, values out, on demand. Exemplars: `code/uuid-generator`,
`security/password-generator`.

Provides: the options panel, a "Generate" button (also Ctrl or Command with Enter), bulk count, a
prominent single value or a list with a "Copy" on each item (a text area beyond 24 items),
announcements, and under the values the [result bar](#resultbar): Save, Copy (all of them), and
Share where the browser has a share sheet. Once there is a value, Save is the filled button and
Generate is not.

```tsx
<GeneratorShell
  fields={fields}
  noun={s.noun}
  bulk={{ default: 1, max: 100 }}
  filename="passwords.txt"
  generate={(options, index) => generatePassword(options)}
  detail={(value, options) => <StrengthMeter value={value} options={options} />}
/>
```

| Prop                      | Notes                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `generate`                | `(options, index) => string`, sync or async. Called once per item. Throw `ToolError` for impossible options. |
| `fields`, `initialValues` | Options, and starting values for them.                                                                       |
| `noun`, `nounPlural`      | Lowercase name of one result, used in labels: "Generate 5 UUIDs".                                            |
| `bulk`                    | `{ default, max }`, or `false` for exactly one value.                                                        |
| `detail`                  | Extra content under a single value (strength, explanation).                                                  |
| `headline`                | `(values, options) => string`: what the result bar says was made. Default "Generated 5 UUIDs".               |
| `persist`                 | `'hash'` to keep options in the URL. Default `'none'`.                                                       |

Values regenerate whenever an option changes and when the button is pressed.

## CalculatorShell

A form in, figures out, recalculated on every change. Exemplars: `calc/unit-converter`,
`calc/percentage-calculator`, `calc/timestamp-converter`, `business/loan-calculator`,
`design/color-converter`.

Provides: the form, reset, the result pane, "Copy link", URL-hash state, announcements, and under
the result the [result bar](#resultbar): "Copy summary" (the tool's name, the inputs, the figures
and, with `persist="hash"`, the link, as plain text; tables are left out, they have their own
copy), Share where the browser has a share sheet, and Print.

Print prints the calculation and not the page: the title, the inputs as a short list in place of
the form, the result with every table at full length, and a last line with the tool, the day and
the page's address (with the form's values when `persist="hash"`, bare otherwise). See
[Printing](#printing).

```tsx
<CalculatorShell
  fields={fields}
  formTitle={s.loan}
  resultTitle={s.repayments}
  compute={(values) => loanReadout(values)}        // returns a Readout; throw ToolError when impossible
  formExtra={({ values, set }) => <Button onClick={() => set('input', String(Date.now()))}>{s.now}</Button>}
  resultExtra={(values, readout) => <Chart … />}
/>
```

| Prop            | Notes                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `compute`       | **Pure and synchronous**: `(values) => Readout`. It runs during render.                                              |
| `initialValues` | Starting values for the form, instead of the fields' defaults.                                                       |
| `persist`       | `'hash'` (default): inputs live in the address, e.g. `#amount=250000&rate=6.5`. Use `'none'` for anything sensitive. |
| `layout`        | `'side'` (default) or `'stack'`.                                                                                     |
| `formExtra`     | Receives `{ values, set, patch, reset, pristine }`: quick-fill buttons, a picker.                                    |
| `resultExtra`   | Extra content under the readout.                                                                                     |
| `headline`      | `(values, readout) => string`: what the result bar says. Default: the first figure with its label.                   |

Only values that differ from where the route starts are written to the address, so links stay
short. On a preset route that starting point is the preset's values: a link copied there reopens
the preset in the state it was copied in.

## InspectorShell

Text or a file in, a structured readout out. Exemplars: `code/jwt-decoder`, `text/word-counter`,
`code/regex-tester` (worker with a time limit), `security/hash-generator` (text or file, worker
with progress), `image/image-to-text` (file only, OCR engine).

Provides: the input area and/or file drop, sample, paste, clear, options (as a bar or a side
panel), the text and file limits, the readout pane with empty, progress and error states, and under
the readout the [result bar](#resultbar): the readout as a plain-text report to Save, Copy, or
Share where the browser has a share sheet.

```tsx
<InspectorShell
  fields={fields}
  source="both" // 'text' (default) | 'file' | 'both'
  input={{ label: s.token, placeholder: s.pasteToken, sample: s.sample, rows: 8 }}
  file={{ title: s.dropAnImage }}
  resultTitle={s.decoded}
  emptyHint={s.emptyHint}
  inspect={async ({ text, file }, options, { signal, progress }) => readout}
/>
```

| Prop                      | Notes                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect`                 | `({ text, file }, options, { signal, progress }) => Readout`, sync or async. Exactly one of `text` / `file` is set. Throw `ToolError` for unreadable input.    |
| `fields`, `initialValues` | Options, and starting values for them.                                                                                                                         |
| `source`                  | What the tool takes.                                                                                                                                           |
| `input`                   | `{ label, placeholder, sample, prose, rows }`.                                                                                                                 |
| `file`                    | `{ accept, title, hint }`. `accept` left out is what `accepts` in `meta.ts` declares.                                                                          |
| `optionsPlacement`        | `'bar'` (default, above) or `'side'` (under the input).                                                                                                        |
| `report`                  | `{ filename, headline }`. The report's file name (default `<slug>-report.txt`) and what the bar says was found (default: the first figure, or "Report ready"). |
| `layout`                  | `'split'` (default, side by side on desktop) or `'stack'`.                                                                                                     |

`inspect` re-runs when options change. If the analysis is slow and an option only changes
presentation, cache the raw result at module level and rebuild the readout from it (see
`security/hash-generator/Tool.tsx`).

## VisualShell

Controls beside a live preview, with export. Exemplars: `social/qr-code-generator` (canvas plus SVG
export), `social/social-image-resizer` (canvas with a source image),
`design/css-gradient-generator` (DOM preview plus CSS).

Provides: the controls pane with reset, the preview (with a transparency checkerboard), pixel
dimensions, copyable code snippets, a source image picker with the file limit, error display,
URL-hash state, and under the preview the [result bar](#resultbar).

For a canvas, Save saves the first of `formats`; the other formats ("Save as JPG") and the
`exports` are under the caret beside it, Copy is there where the browser can put a picture on the
clipboard, and Share where it can share one. The picture's file is made after each repaint, ahead
of the tap, so that Safari opens the share sheet. For a `preview` (things CSS draws), the first
`code` snippet is the result: the bar saves, copies and shares it, and `exports` are under the
caret. Every snippet keeps its own "Copy", and "Save" if it has a `filename`.

```tsx
// Canvas: anything that ends up as an image
<VisualShell
  fields={fields}
  source={{ title: s.chooseAnImage, decode: decodeBitmap }}   // optional; the file types come from meta.ts;
  // decodeBitmap (@/engines/image-canvas) opens HEIC in every browser: pass it when accepts takes HEIC
  canvas={{
    size: (values, source) => ({ width: 1200, height: 630 }),
    draw: (context, values, { width, height, source }) => { … },   // may be async; may throw ToolError
    filename: (values) => 'card',
    formats: ['png', 'jpeg', 'webp'],
    alt: (values) => s.previewOf(values.title),
  }}
  exports={(values) => [{ label: s.downloadSvg, filename: 'code.svg', mime: 'image/svg+xml', build: () => svgText }]}
  footer={(values) => warnings.map((text) => <Notice key={text} tone="warn">{text}</Notice>)}
/>

// DOM: things CSS draws
<VisualShell
  fields={fields}
  preview={(values) => <div role="img" aria-label={describe(values)} style={{ background: css }} className="h-64 w-full rounded-md" />}
  code={(values) => [{ label: 'CSS', text: code`background: ${css};`, filename: 'gradient.css' }]}
/>
```

`size` must not throw; return a fallback size and let `draw` throw the `ToolError`. A `draw` that
reads the canvas back with `getImageData` on every paint sets `readsPixels: true`, so the canvas is
kept in memory and each read is a copy rather than a stall on the graphics card; a picture read once
per source is better kept in a `WeakMap` keyed by the source (see
`design/color-blindness-simulator`). `persist` defaults to `'hash'`; pass `'none'` when the fields
may hold something private. `initialValues` gives the controls a starting point other than the
field defaults.

Only the formats this browser really writes are offered (no WebP in Safari): the shell asks the
`image-formats` area. Put the format every browser writes first in `formats`: it is what Save
saves. Copy starts the clipboard write inside the click, as Safari requires. `headline`
(`(values) => string`) words the bar's headline; the default is "Image ready", or "CSS ready" for
a snippet labelled CSS.

## Custom layouts

When no shell fits (two inputs, an editor, a timer), compose the tool from `@/ui`. `text/text-diff`
is the reference. A custom layout does for itself what the table at the top lists:

```tsx
'use client';

import { ErrorNotice, ToolLayout, useFieldValues, useInputLimits, useToolRuntime } from '@/ui';
import { fields } from './options';

export default function MyEditor() {
  // Starting values: field defaults, then yours, then a preset's. Reset returns to them.
  const { values, set, reset, pristine } = useFieldValues(fields, {
    persist: 'hash', // optional
    initialValues: { zoom: 100 }, // optional
  });
  // The limits declared in meta.ts, and the checks that apply them.
  const { checkText, checkFile, admit } = useInputLimits();
  // What the page says about this route: its id, its host, the file types it declares.
  const runtime = useToolRuntime();

  function takeText(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge); // show it with <ErrorNotice error={refusal} />
    if (!tooLarge) setText(next);
  }

  return <ToolLayout>…</ToolLayout>;
}
```

- **Options** go through `useFieldValues`, even if you draw the controls yourself. That is what
  lets the tool host presets and keeps links working on preset routes.
- **Every way in** goes through a limit check before anything is read: `checkText(text)` for text,
  `checkFile(file)` for one file, `admit(files, { count, bytes })` for a set (it returns the files
  to take and a sentence for each one turned away).
- **File inputs** use `<Dropzone accept={runtime?.files?.accept} …>`, so the page offers exactly
  what `meta.ts` declares. A `Dropzone` is also where the site sends files meant for the tool:
  handed over from the file launcher, or dropped or pasted elsewhere on the page. A custom file
  input that is not a `Dropzone` gets the same by calling `useToolFileTarget` once.
- **The result** leaves through `LazyResultBar`, not through loose copy and download buttons: see
  [ResultBar](#resultbar). Where the tool has a run button, the bar takes its place while the work
  runs and while there is something to save, so Run, Cancel and Save are one spot
  (`pdf/compress-pdf` is the reference), and `useRunShortcut(run)` gives it Ctrl/Cmd+Enter.
- Loading, empty and error states, live regions for results, keyboard operation and a layout that
  works at 360 px are yours to provide. Use `Pane`, `EmptyState`, `ErrorNotice`, `Notice` and
  `Readout`; they already meet the accessibility target.

Custom layouts that use the bar today: `pdf/compress-pdf`, `pdf/text-to-pdf`,
`pdf/pdf-metadata-editor`, `text/markdown-editor`, `text/lorem-ipsum-generator`,
`code/gitignore-generator`, `business/invoice-generator` (Print only), `media/video-to-gif`,
`media/voice-recorder` and `media/screen-recorder`. The other custom layouts still have buttons of
their own and no Ctrl/Cmd+S.

## Readout

`@/lib/readout` (types) and `<Readout data={…} />` from `@/ui`. A structured result that
`logic.ts` can build without React. `CalculatorShell` and `InspectorShell` render it for you, with
the summary in a live region they keep mounted (`ReadoutStatus`). Rendering a Readout yourself in
place of an empty or error state, do the same: `<ReadoutStatus summary={data?.summary} />` in every
state, then `<Readout data={{ ...data, summary: undefined }} />`.

```ts
const readout: Readout = {
  summary: { tone: 'ok', text: s.matches(3) }, // announced to screen readers
  sections: [
    {
      kind: 'stats',
      stats: [{ label: s.monthlyPayment, value: '1,199.10', hint: s.optionalHint }],
    },
    {
      kind: 'rows',
      title: s.claims,
      rows: [{ label: s.issuer, value: '…', mono: true, copy: true, tone: 'danger', hint: '…' }],
    },
    { kind: 'code', title: s.payload, text: json, wrap: true },
    {
      kind: 'table',
      title: s.yearByYear,
      columns: [s.year, s.balance],
      rows: [['1', '245,207.75']],
      numeric: [0, 1],
    },
    {
      kind: 'segments',
      title: s.changes,
      segments: [{ text: 'same ' }, { text: 'gone', tone: 'remove' }, { text: 'new', tone: 'add' }],
    },
    { kind: 'note', tone: 'warn', text: s.caveat },
  ],
};
```

Tones: `neutral`, `info`, `ok`, `warn`, `danger`. Segment tones: `hit` (a match), `add`, `remove`.
The first stat in a `stats` section is the headline.

What a readout lets out, without the tool asking:

- **A figure copies itself.** Each stat's value is a button named "Copy Monthly payment, 353.37".
- **A table** has "Copy table" (tab-separated, header first: it pastes into a spreadsheet as
  cells) and "Save CSV" (named after the table's title, with a byte-order mark so a spreadsheet
  reads it as UTF-8). Both are made on the device from the rows on the page. A cell that a
  spreadsheet would run as a formula is given a leading apostrophe; plain numbers are left alone
  (`@/lib/table`).
- **Copy buttons carry their word**, and a name that says what they copy ("Copy SHA-256").
- **On paper** a table and a code block are printed whole, with no scroll box.

**Tables are for a few hundred rows.** A `table` section renders every row it is given. For a
result that may run to thousands (a CSV, a spreadsheet, a query result), show the first few hundred
with a note saying how many there are, and offer the whole result as a download.

## ResultBar

The one place a result is stated and leaves the page: what was made, then Save, Copy and Share, then
where it can go next. `TextTransformShell` and `FileConverterShell` render it for you. A custom
layout uses it directly, in place of loose copy and download buttons, so the same words sit in the
same order in every tool.

```tsx
import { LazyResultBar as ResultBar, preloadResultBar } from '@/ui';

// One file or several. Save is "Save" for one and "Save all as ZIP" for more.
{outputs.length > 0 || running ? (
  <ResultBar
    status={running ? 'working' : 'done'}
    headline={s.pagesSaved(outputs.length)}
    detail={formatBytes(total)}
    outputs={outputs}
    zipName="pages.zip"
    progress={fraction}
    progressLabel={s.pageOf(page, pages)}
    onCancel={cancel}
    onRunAgain={run}
    runAgainLabel={s.splitAgain}
  />
) : null}

// Text.
<ResultBar status="done" headline={s.decoded} text={{ value, filename: 'decoded.txt' }} />

// A picture drawn on demand, such as a canvas.
<ResultBar status="done" headline={s.codeReady} image={{ filename: 'code.png', blob: () => toPng() }} />

// Figures: copied and shared as a plain-text summary.
<ResultBar status="done" headline={s.payment(amount)} readout={{ summary: () => summaryText() }} />

// A picture with other formats: the others go under the caret beside Save.
<ResultBar
  status="done"
  headline={s.codeReady}
  image={{ filename: 'code.png', blob: () => toPng(), version: painted }}
  alternatives={[{ label: s.saveAsSvg, filename: 'code.svg', mime: 'image/svg+xml', content: () => svgText }]}
/>

// A document that is printed, not saved.
<ResultBar status="done" headline={s.readyToPrint} onPrint={() => window.print()} printLabel={s.printOrPdf} />
```

Render nothing until there is a run to speak of: the bar has no empty state.

Import it as `LazyResultBar`, as above and as the shells do. The bar is only needed once a tool has
made something, so its code is fetched on demand and is not part of what the page downloads to
start with (`pnpm weight` holds every tool page to a budget). Call `preloadResultBar()` when a
result becomes likely, such as when a file is added, so the bar is there by the time the run ends;
never on mount. If the code arrives after a run has finished, the bar still brings a phone to the
result; if it cannot be fetched at all, a notice says so and offers to try again.

A result that is on the page before anyone has touched it (a tool that runs on empty input) does not
fetch the bar either: it waits for the first sign of a person (a pointer, a touch, a key, a scroll).
Give `LazyResultBar` a `fallback` for that moment, the plain ways out, so the result is never
without them: a Save and a Copy button inside `<StandingResult headline name>`, which draws them in
the bar's own box under the same headline and file name, so that nothing below moves when the bar
takes over. Every shell does this. A sign of a person given at any time since the page opened
counts, including while the bar was off the page. `ResultBar` itself is exported
too, for a page whose budget has room for it from the first paint.

| Prop                                     | Notes                                                                                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                                 | `working`, `done`, `partial` (some inputs failed; Save acts on the rest), `stopped` (cancelled part-way; what finished can be saved), `stale` (the options or input changed since), `failed` (the bar becomes the error notice).                  |
| `headline`, `detail`                     | What was made, as a sentence from your strings table, and the rest of it set apart: "2 files done" and "5.2 MB → 3.43 MB, 34% smaller".                                                                                                           |
| `outputs` / `text` / `image` / `readout` | The result: files, `{ value, filename, mime, copyLabel }`, `{ filename, blob() }`, or `{ summary }`. Give one.                                                                                                                                    |
| `image.version`                          | Anything that changes whenever the picture does (a repaint counter). With it the bar makes the picture's file ahead of the tap, and Share is disabled for the moment that takes. Without it the file is made at the tap, which Safari may refuse. |
| `alternatives`                           | Other ways to save the result, under the caret beside Save: `{ label, filename, content(), mime?, failed? }`. `content` may return a Blob or text. A renamed result keeps its new name with the alternative's extension.                          |
| `onPrint`, `printLabel`                  | Shows "Print" (or `printLabel`). It is the filled button when there is nothing to save or copy.                                                                                                                                                   |
| `onSaved`                                | Called when Save has handed the result itself to the browser as a download: the moment an editor can stop warning about unsaved work.                                                                                                             |
| `zipName`                                | Archive name for several files. Default `files.zip`.                                                                                                                                                                                              |
| `listed`                                 | The files already have a save button each (in a queue, or in `children`): a single file's name is then shown as text, not as a second button that saves it.                                                                                       |
| `progress`, `progressLabel`, `onCancel`  | While `working`: the bar shows progress, and Cancel where Save will be.                                                                                                                                                                           |
| `error`                                  | While `failed`: whatever was thrown.                                                                                                                                                                                                              |
| `onRunAgain`, `runAgainLabel`            | The run button once there is a result ("Merge PDFs again"), the filled button while `stale`, and "Try again" after a failure.                                                                                                                     |
| `runShortcut`                            | What `useRunShortcut` returned: names the keys in the run-again button's tooltip.                                                                                                                                                                 |
| `staleNote`                              | Why the result is stale. Default "Made with your earlier settings."                                                                                                                                                                               |
| `onShowProblem`                          | While `partial`: shows "Show the problem". Scroll to and focus what failed.                                                                                                                                                                       |
| `takeFocus`                              | Pass true when the control that started the run had keyboard focus and is about to go away: Cancel takes the focus over.                                                                                                                          |
| `next`, `onNext`                         | Tools the result can go to. Pass `useToolRuntime()?.next`; the row is absent while that is.                                                                                                                                                       |
| `label`, `region`                        | Accessible name (default "Result"), and whether the bar is a landmark region rather than a group.                                                                                                                                                 |
| `children`                               | Per-file rows, shown between the headline and the actions.                                                                                                                                                                                        |

What it does for you:

- **Save** is the one filled button once a result exists. Several files are saved as one ZIP, and a
  caret beside the button opens "Save each file" (up to ten files) and "Save as…" (where the browser
  has a save dialog). The save dialog is never the default.
- **The name** is shown with a pencil. Enter or leaving the field keeps a new name, Escape does
  not; the extension is fixed. For several files it is the archive's name. On desktop Chromium the
  name can be dragged out of the page as the file.
- **Copy** is there for text, for figures, and for a single picture where the browser can put
  pictures on the clipboard. Otherwise it is absent.
- **Share** is there only where the browser says it can share this result: `navigator.canShare`
  with the real files, or `navigator.share` for text. It hands the share sheet the `File` objects
  themselves; more than ten files, or a set the browser refuses, go as one ZIP where it shares a
  ZIP. Nothing is uploaded, and no link carries a file's name or contents. A line under the buttons
  says so until Share has been used once or the line is dismissed; that yes-or-no is the only thing
  the bar stores. Where the browser has no share sheet there is no button, and nothing stands in
  for it.
- **Other ways to save** (`alternatives`) join that caret: another format of a picture, an export.
  Save itself always saves the result in its first form.
- **On an iPhone or iPad**, where the browser can share the files, the one button is "Save or
  share" and opens the device's share sheet with the files themselves, because a plain download
  there opens a PDF or a picture in the tab, over the tool. The share sheet holds "Save to Files".
  A plain download stays under the caret as "Download instead", and is what happens if the sheet
  cannot be opened at all. A ZIP for the sheet is packed ahead of the tap. Text and figures keep
  Save, Copy and Share as they are everywhere. (Not yet checked on a real iPhone: it is tested
  with the share sheet stood in for.)
- **Ctrl or Command with S** saves the result (or opens that share sheet) from anywhere on the
  page while there is one to save. It is left to the browser while the bar has nothing to save,
  while a name is being typed in the bar, and when a handler nearer the key has already taken it.
  With several bars on a page, the one holding the focus answers, or else the first. The Save
  button's tooltip names the keys on devices likely to have a keyboard.
- **Print** asks the browser for its print dialog. See [Printing](#printing).
- **Keyboard and screen readers.** Cancel and Save are the same button in the same spot. When a run
  ends with focus still on it, focus moves to the headline; if the run fails, to "Try again"; if
  the person has moved on, focus is left alone. `FileConverterShell` puts it back on the run
  button when a run leaves nothing to show (cancelled first, or every file failed). Tab order follows the visual order. Every button's name is complete: "Save
  report-merged.pdf, 166 KB". The headline is not announced by the bar: announce it through your
  status region, as the shells do.
- **Phones.** Buttons are at least 44 px. When a run finishes with the bar off screen, the page
  scrolls once so its top is a third of the way down, without animation under reduced motion. A
  result that appears without a run, such as live text, never scrolls the page.

Tests: `src/ui/ResultBar.test.ts` (what each button asks the browser to do),
`src/ui/LazyResultBar.test.ts` (late and failed loading), `src/shells/shells-result-bar.test.ts`
(what each shell gives the bar), `e2e/result-bar.spec.ts` and `e2e/result-bar-2.spec.ts` (every
browser project).

### Printing

A tool page on paper is the result and not the page around it. The print rules at the end of
`src/app/globals.css` leave out the site's header and footer, the breadcrumb, the page's blurb, the
article, related tools, toasts and the result bar; every `Button` and `IconButton` leaves itself
out; a dark theme prints with the light colors. A shell or a custom layout adds what paper then
lacks, with two components that the screen does not show:

```tsx
import { PrintFooter, PrintInputs, printPage } from '@/ui';
import { inputLines } from '@/lib/summary';

<Pane title={s.inputs} className="print:hidden">…the form…</Pane>
<PrintInputs inputs={inputLines(fields, values)} />   {/* the form's values as a short list */}
<Pane title={s.result}>…</Pane>
<ResultBar … onPrint={printPage} />
<PrintFooter link />   {/* "Worked out with <tool> on <day> · <address>"; `link` keeps the fragment */}
```

Use `print:hidden` on what should stay off paper and `hidden print:block` on what only paper
shows. The page is laid out on the device and handed to the system's print dialog; nothing is
sent anywhere. The site's rules carry no weight (`:where()`), so a tool that prints a sheet of its
own under `<body>`, as `business/invoice-generator` does, still decides what paper shows.

## UI components

From `@/ui`. All are keyboard accessible, labelled and themed.

| Component                                                                                       | Use                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ToolLayout`                                                                                    | Outer wrapper giving a tool consistent vertical spacing. Shells use it; use it in custom layouts.                                                                                                                    |
| `Pane`                                                                                          | The basic surface: `title`, `actions` (header buttons), `footer` (status line), `flush` (no padding).                                                                                                                |
| `Card`                                                                                          | A plain bordered surface for an options bar.                                                                                                                                                                         |
| `Button`                                                                                        | `variant`: `primary` (one per view), `secondary` (default), `ghost`, `danger`. `size`: `sm`, `md`, `lg`. `icon` for a leading icon.                                                                                  |
| `IconButton`                                                                                    | Icon only. `label` is required and becomes the accessible name and tooltip. `caption` adds the action's word beside the icon at 1024 px and wider; it must be part of `label`.                                       |
| `TextInput`, `TextArea`, `NumberInput`, `Select`, `Segmented`, `Toggle`, `Slider`, `ColorInput` | Controlled form controls taking `label`, `value`, `onChange`, optional `hint`. Text controls accept `hideLabel` and `mono`; `TextArea` has `bare` for filling a `Pane`.                                              |
| `FieldsForm`                                                                                    | Renders a set of `fields`. `layout`: `row`, `stack`, `grid`.                                                                                                                                                         |
| `Dropzone`                                                                                      | Drag and drop, paste and file picker: `accept`, `multiple`, `onFiles`, `compact`. See below for what it says and does by itself.                                                                                     |
| `ResultBar`, `LazyResultBar`                                                                    | What was made, then Save, Copy, Share and the next tools. See [ResultBar](#resultbar). Use it for a tool's result rather than loose copy and download buttons.                                                       |
| `CopyButton`                                                                                    | `text` (string or function), `label` (give one: a copy button carries its word), `what` for a fuller accessible name ("Copy SHA-256"; it must contain the label). Shows a toast, including when the browser refuses. |
| `DownloadButton`                                                                                | `filename`, `content` (string, Blob, or function), `label` (give one), `what` for a fuller accessible name ("Save notes.txt"), `type`.                                                                               |
| `FileName`                                                                                      | A file's name on one line, shortened in the middle so its end stays readable; a shortened name is a button that shows the whole name. Use it wherever a file is listed.                                              |
| `PrintInputs`, `PrintFooter`, `printPage`                                                       | What only a printed page shows, and the call that prints. See [Printing](#printing).                                                                                                                                 |
| `Notice`                                                                                        | Inline message. `tone`, `title`, `actions`, `role` (`status` or `alert`).                                                                                                                                            |
| `ErrorNotice`                                                                                   | Pass whatever was thrown: shows a `ToolError` as written, anything else generically.                                                                                                                                 |
| `EmptyState`                                                                                    | Placeholder for a region with nothing to show yet: `icon`, `title`, text, `actions`.                                                                                                                                 |
| `ProgressBar`                                                                                   | `value` 0 to 1 or null for indeterminate; `label` required. Moves smoothly and never backwards; a new `key` starts it again.                                                                                         |
| `DrawnCheck`, `ChangeMark`                                                                      | The marks for "done" and "this just changed". See [Motion](#motion).                                                                                                                                                 |
| `Readout`                                                                                       | Renders a `Readout` (above).                                                                                                                                                                                         |
| `ReadoutStatus`                                                                                 | A result's summary in a live region kept mounted between results (above).                                                                                                                                            |
| `SafeHtml`                                                                                      | The only way to render HTML derived from user input. Sanitises with DOMPurify. `profile`: `html` or `svg`.                                                                                                           |
| `Badge`, `Kbd`, `Spinner`, `Skeleton`                                                           | Small pieces.                                                                                                                                                                                                        |
| `toast(message, { tone, action })`                                                              | Brief confirmation of an action ("Copied"). Not for results or errors people need to read. `action: { label, run }` adds one button (Undo, a next step).                                                             |

Icons come from `lucide-react`. Mark decorative icons `aria-hidden="true"`.

**What `Dropzone` does by itself**, so a tool never repeats it:

- It speaks to the device. With a touch screen and no hover (a phone, a tablet) it shows one
  full-width button, "Choose PDFs" or "Choose an image" (the noun comes from `accept`), and where
  the picker can take files from; `title` and `hint` are the words for a mouse, and are hidden
  there. The switch is a CSS media query, so nothing moves after hydration.
- On a tool page it states the file limit the shells enforce ("Up to 500 files"), from `limits` in
  `meta.ts` or the site's default.
- A file it cannot take is not dropped in silence. A notice stays under it, naming the file and
  its kind ("Merge PDF cannot take holiday.jpg (JPEG image).") with up to two links to tools that
  can take it, best first: one that turns it into something this tool takes, otherwise the most
  relevant ones. The kind table and the list of tools (`/file-routes.json`, see
  `src/lib/file-routes.ts`) load only when a file is refused. The notice goes on Dismiss or at the
  next intake. File names never leave the page.

**`ErrorNotice` and "Try again".** Give it `onRetry` where the same run can be started again. A
`ToolError` made with `retry: true` (an engine that could not be downloaded while offline, see
`src/lib/vendor/engine-size.ts`) then carries a "Try again" button. The file and inspector shells
pass `onRetry` already.

## UI areas

`@/ui` is the general kit: what any tool might use. A shared component with a job of its own, and
weight of its own, lives in an **area**: a folder `src/ui/<area>/` imported as `@/ui/<area>`.

```
src/ui/<area>/
  index.ts     the area's public components and hooks. The only file a tool may import
  *.tsx        private parts
```

The rule, which lint enforces:

- A tool imports an area by name (`import { PageGrid } from '@/ui/pdf-pages'`), never a file
  inside it.
- An area is **not** re-exported from `@/ui`. A tool that does not use it does not pay for it.
- An area may use the general kit, `@/lib` and engines. It never imports a shell, a tool or the
  site. Its logic lives in an engine (`src/engines/<family>/`); the area is the interface to it.
- An area keeps its words in the shared catalogue, `src/strings/ui/<area>.ts`.
- Areas are shared modules, one per capability, with tests in every browser project. Add or update
  them in a dedicated pull request rather than inside a tool-only PR.

Areas so far:

| Area                 | Gives                                                                                                                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@/ui/pdf-pages`     | The page desk: the pages of one or more PDFs as thumbnails to select, drag, rotate and delete, and the way to write the result ([below](#uipdf-pages-the-page-desk)).                                                                                     |
| `@/ui/image-formats` | `useEncodeTypes()` (what this browser writes, probed once per visit), `useWritableFormat(fields, key, typeOf, preferred)` (a format choice narrowed to those, starting at the best) and `WritableFormatNotice` (says what was left out, before any work). |
| `@/ui/pdf-stage`     | The page stage: one page of a PDF drawn to fit its column, with boxes on it that a person places, drags, resizes and removes by pointer, finger or keyboard; opening a file with its password; page navigation ([below](#uipdf-stage-the-page-stage)).    |

### `@/ui/pdf-pages`: the page desk

The pages of one or more PDFs as thumbnails that a person selects, drags, rotates and deletes, and
the way to write the result. Exemplars: `pdf/pdf-page-organizer` (everything), `pdf/reorder-pdf-pages`
(moving only), `pdf/delete-pdf-pages` (taps mark pages for deletion). The list of pages, every
operation on it and its undo history are the page model in `@/engines/pdf-pages`; the area is the
interface to it. `src/ui/pdf-pages/README.md` has the details.

```tsx
'use client';

import { PageDesk, PageOutput, usePageDesk, type PageFeatures } from '@/ui/pdf-pages';
import { reorderPlan } from './logic';
import { s } from './strings';

// Module level, like fields: what this tool's desk can do.
const FEATURES: PageFeatures = { reorder: true, rotate: true, remove: true };

export default function MyPageTool() {
  const desk = usePageDesk(); // the open files, the page list (desk.list) and its history
  return (
    <PageDesk desk={desk} features={FEATURES} emptyTitle={s.emptyTitle} emptyHint={s.emptyHint}>
      <PageOutput
        desk={desk}
        label={s.makePdf}
        // logic.ts turns the list into what to write, or throws a ToolError saying why not.
        plan={() => reorderPlan(desk.list, desk.sources[0]?.name ?? '')}
      />
    </PageDesk>
  );
}
```

| Piece                      | Notes                                                                                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usePageDesk()`            | One per tool. `list` (a `PageList` from the engine), `sources`, `apply(change)` for an undoable step, `undo`, `redo`, `reset`, `addFiles`, `write(parts)`, `blockedBy` (protected files that kept pages come from).                                                                           |
| `PageDesk`                 | The whole surface: the drop area (file types and limits from `meta.ts`), a password dialog for protected files, the files, the selection bar, the action bar and the grid. `features` turns on `reorder`, `rotate`, `remove`, `duplicate`, `blank`, `split`, `manyFiles`, and `tap: 'mark'`.  |
| `PageOutput`               | The button that writes the PDF (in a worker, with progress and Cancel) and then offers it. `plan()` returns `{ files: [{ name, pages }], zipName? }`: one file is downloaded as it is, several are zipped. The result is withdrawn as soon as the pages change.                               |
| `PageGrid`, the two bars   | The parts, for a layout of your own. `PageDesk` loads them when the first file arrives; importing them yourself brings their code with the page.                                                                                                                                              |
| `tap: 'mark'`              | A tap, Space or Enter marks a page for deletion at once, and pages keep the numbers they have in the file. For a view where nothing moves; it switches `reorder` off.                                                                                                                         |
| Protected files            | Can be opened for viewing with their password and are then never saved from: `desk.blockedBy` lists them, `PageOutput` disables itself and says why (users can unlock a PDF first with `pdf/unlock-pdf`).                                                                                     |
| What the tool still writes | `meta.ts` (with `flags: { heavy: true, needsWorker: true }`, `accepts`, `limits`), its own words for the empty state and the button, and a `logic.ts` that builds the plan from the list with the engine (`livePages`, `splitParts`, `isReordered`, `isChanged`, `pdfFileName`) and tests it. |

The grid is a listbox of options: arrow keys move the focus in two dimensions, Space selects,
Shift extends, Enter or M picks pages up to move them, Delete removes, R rotates, Ctrl/Cmd+Z
undoes, and every step is announced. Dragging uses pointer events (a long press lifts a page under
a finger), thumbnails are drawn by pdf.js only near the screen and released far from it, and at
most 5,000 pages are laid out (`MAX_GRID_PAGES`): state that limit in your FAQ.

### `@/ui/pdf-stage`: the page stage

One page of a PDF at a time, drawn to fit its column, with rectangles on it that a person places,
drags, resizes and removes: a signature, a date, a redaction box. Exemplars: `pdf/sign-pdf` (marks
that keep their shape, placed by a click) and `pdf/redact-pdf` (marks drawn by dragging, resized
from any side). A mark is a rectangle in fractions of the page as shown; moving, resizing,
clamping and converting one to pixels or to the page's own coordinates is `@/engines/page-marks`,
and the area is the interface to it. `src/ui/pdf-stage/README.md` has the details.

```tsx
'use client';

import { PageNav, PasswordPrompt, PdfStage, usePdfFile } from '@/ui/pdf-stage';

export default function MyEditor({ file }: { file: File }) {
  const { state, unlock } = usePdfFile(file); // opening, locked, ready or failed
  const [page, setPage] = useState(1);
  const [marks, setMarks] = useState<StageMark[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  if (state.status === 'locked') {
    return <PasswordPrompt name={file.name} note={s.protectedNote} {...state} onSubmit={unlock} />;
  }
  if (state.status !== 'ready') return null;
  return (
    <>
      <PageNav page={page} pageCount={state.pageCount} onPage={setPage} />
      <PdfStage
        pdf={state.pdf}
        pageNumber={page}
        label={s.pageLabel(page, state.pageCount)}
        marks={marks}
        selected={selected}
        onSelect={setSelected}
        onChange={(id, mark) => setMarks(/* the mark with this id, replaced */)}
        onRemove={(id) => setMarks(/* without it */)}
        onDraw={(mark) => setMarks(/* with a new one: a drag across empty paper */)}
        renderMark={(mark, isSelected) => <span className="block size-full" />}
      />
    </>
  );
}
```

| Piece                   | Notes                                                                                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usePdfFile(file)`      | Opens one PDF with pdf.js and lets go of it when the file changes or the component goes. `state` is `opening`, `locked` (with `wrongPassword`, `trying`), `ready` (`pdf`, `pageCount`, `bytes`, `protection`: `none`, `password` or `restricted`) or `failed`. `unlock(password)`. |
| `PdfStage`              | The page and its marks. It holds no marks: it shows the ones given and reports `onChange`, `onRemove`, `onDraw` (a drag across empty paper) and `onPlace` (a tap on it). A mark may carry a `ratio` to keep its shape and `handles: 'all'` for side handles as well as corners.    |
| `PageNav`               | Previous, "Page 2 of 5", Next; the indicator is a live region.                                                                                                                                                                                                                     |
| `PasswordPrompt`        | The in-page form for a protected file. `note` says what the tool will do with it, before anyone types. The password goes to pdf.js and nowhere else.                                                                                                                               |
| `drawPage`              | One page onto a new canvas at a size the caller chooses (a width, a DPI), cancellable: for a tool that writes pixels of its own, such as a flattened page. Empty the canvas with `releaseCanvas`.                                                                                  |
| Protected files         | pdf.js opens them with their password, but pdf-lib cannot write into one. A tool says what it does instead (`pdf/redact-pdf` flattens every page; `pdf/sign-pdf` saves page pictures) or refuses in words.                                                                         |
| What the tool still has | Its marks and what they mean, `renderMark`, a `logic.ts` that turns marks into a PDF with the engine (`markToPageRect`, `markToPixels`) and tests it, and `meta.ts` with `flags: { heavy: true, needsWorker: true }`. Load the editor with `lazy(() => import('./Editor'))`.       |

Every mark is a button at least 24 px a side: Tab reaches it, arrow keys move it (Shift for
larger steps), Alt with an arrow key resizes it, Delete or Backspace removes it, and each change
made from the keyboard is announced with its position. Paper stays white in both themes, so what
`renderMark` draws uses fixed on-paper colours, in an inline `style`.

## Hooks

From `@/ui`.

| Hook                                                 | Use                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useFieldValues(fields, { persist, initialValues })` | State for a set of fields: `{ values, set, patch, reset, pristine }`. Applies a preset's values on a preset route. Shells call this for you.                                                                                                                                                                                                                                               |
| `useInputLimits()`                                   | The tool's `limits` with defaults filled in, and `checkText`, `checkTextFile`, `checkFile`, `admit`. Shells call this for you.                                                                                                                                                                                                                                                             |
| `useToolFileTarget({ accept, multiple, receive })`   | Makes the tool the place its page's files go: dropped or pasted anywhere on the page, or handed over from the file launcher. `Dropzone` and the shells call this for you. Pass `paused: true` while mid-run (a disabled `Dropzone` does): files given meanwhile are kept ready and the person is told the tool is busy.                                                                    |
| `useToolTextTarget(receive)`                         | The same for text pasted outside a field or handed over. `TextTransformShell` and `InspectorShell` call this for you.                                                                                                                                                                                                                                                                      |
| `useToolRuntime()`                                   | What the page tells the tool: `{ id, title, host, initialValues, files, limits }`, or null outside a tool page. Rarely needed: the two hooks above read it.                                                                                                                                                                                                                                |
| `useLiveResult(input, compute, delayMs)`             | Debounced, cancellable async computation that ignores stale results. `input` must be memoised. Returns `{ outcome, pending }`.                                                                                                                                                                                                                                                             |
| `useDebouncedValue(value, ms)`                       | The value once it has stopped changing.                                                                                                                                                                                                                                                                                                                                                    |
| `useStoredState(name, initial, validate?)`           | `useState` persisted to localStorage, for small preferences. Name it `<category>/<slug>:<what>`. Never for user content. A stored value of another shape than `initial` reads as `initial`; pass `validate` to check a menu's choices.                                                                                                                                                     |
| `useObjectUrl(blob)`                                 | An object URL that is revoked automatically.                                                                                                                                                                                                                                                                                                                                               |
| `useMounted()`                                       | False during hydration, true after. Rarely needed inside tools.                                                                                                                                                                                                                                                                                                                            |
| `useListMotion()`                                    | Rows of a list slide to their new places and fade out when removed. Put the ref on the list and `data-row` on each row.                                                                                                                                                                                                                                                                    |
| `useSlidingThumb(value)`                             | The highlight of a set of choices travels to the new choice. `Segmented` uses it.                                                                                                                                                                                                                                                                                                          |
| `useRunShortcut(run)`                                | Ctrl or Command with Enter calls `run` from anywhere in the tool; pass `undefined` while it cannot run. Left alone inside a form, a menu, a dialog, an editable region, outside the tool, and when a nearer handler took the key. Returns the keys for the run button's tooltip ("Ctrl+Enter", "⌘Return"), or null where a keyboard is unlikely. Shells with a run button call it for you. |

## Library helpers

Framework-free unless noted. Safe to use from `logic.ts` and from engines.

| Module                   | What is in it                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@/lib/errors`           | `ToolError`, `describeError`, `isAbortError`, `throwIfAborted`, `abortError`.                                                                                                                                                                                                                                                                         |
| `@/lib/strings`          | `defineStrings` (a tool's table of words), `plural` (plural forms by the language's rules), `code` (marks output that is code, not language).                                                                                                                                                                                                         |
| `@/lib/fields`           | `field`, `Fields`, `FieldValues`, `defaultValues`, `startingValues`, `parseValues`, `serializeValues`.                                                                                                                                                                                                                                                |
| `@/lib/readout`          | `Readout` types.                                                                                                                                                                                                                                                                                                                                      |
| `@/lib/format`           | `formatBytes`, `formatNumber`, `formatFixed`, `formatChange`, `formatDuration`, `pluralize`, `clamp`.                                                                                                                                                                                                                                                 |
| `@/lib/number-text`      | `parseNumberText` (a typed number in any common writing: "250,000", "1.234,5", "1 000", "−12"; the rule `NumberInput` uses), `numberText` (a value as a number field shows it, with the visitor's decimal sign), `localeGroupSeparator`, `localeDecimalSeparator`.                                                                                    |
| `@/lib/text`             | `charCount` (as people see characters), `byteLength` (UTF-8), `lineCount`, `textStats`.                                                                                                                                                                                                                                                               |
| `@/lib/files`            | Names: `extensionOf`, `baseName`, `replaceExtension`, `withSuffix`, `uniqueNames`, `fileNameOf`, `mimeFromName`, `matchesAccept`. Bytes: `readBytes`, `readText`, `bytesToBlob`, `dataUrlToBlob`. Images (browser): `decodeImage`, `createCanvas`, `context2d`, `renderScaled`, `canvasToBlob`. Type: `OutputFile`.                                   |
| `@/lib/download`         | `downloadBlob`, `downloadText`, `downloadFile`, `zipFiles`, `downloadZip`, `downloadEach` (several files, one after another), `canSaveAs` and `saveAs` (the browser's save dialog, where it has one), `setDragDownload` (drag a file out of the page) (browser).                                                                                      |
| `@/lib/clipboard`        | `copyText`, `copyImage`, `copyImageFrom` (the same with a function that makes the PNG), `canCopyImage`, `readClipboardText` (browser). They report failure; they do not throw. Call `copyImage` straight from the click, before awaiting anything, and pass it the image or a function that makes it: Safari only copies in the same turn as the tap. |
| `@/lib/share`            | The device's share sheet (browser): `canShareFiles(files)`, `shareFiles(files, { title })`, `shareText(text)`, `shareLink(url, { title })`, each resolving to whether the share happened, never throwing. `sharePlan` and `toFile` are what the result bar uses. Files are shared as files, never as a link.                                          |
| `@/lib/result`           | The rules behind the result bar: `renameFile` (a typed name made safe, extension kept), `sizeStory` (when a percentage is honest), `splitFileName`, `isRasterImage`.                                                                                                                                                                                  |
| `@/lib/table`            | A table as text: `toTsv` (for the clipboard), `toCsv` and `csvBlob` (for a file), `csvFileName`, `guardCell` (a cell a spreadsheet would run as a formula, made harmless).                                                                                                                                                                            |
| `@/lib/summary`          | A result as plain text: `readoutText(readout, { tables })`, `inputLines(fields, values)` (the form as a short list), `calculationSummary({ title, inputs, readout, link })`.                                                                                                                                                                          |
| `@/lib/platform`         | What the page can tell about the device (browser): `isAppleTouchDevice`, `hasCommandKey`, `likelyHasKeyboard`, `shortcutLabel`, `isShortcut`. Used to choose words and which button comes first; nothing is stored or sent.                                                                                                                           |
| `@/lib/worker`           | `createWorkerClient`, `exposeWorker`, `workerCallback`, `transfer`.                                                                                                                                                                                                                                                                                   |
| `@/lib/lazy`             | `lazyLib` for sharing one lazy import.                                                                                                                                                                                                                                                                                                                |
| `@/lib/motion`           | `motionAllowed` and the page-move marks (browser). Every page carries it, so it stays tiny: `@/lib/motion-moves` (`readyToMove`, `moves`: the script-driven moves in `motion-flip.ts`, loaded on demand, with the times and curves for script, `DURATION` and `EASING`) and `@/lib/motion-nav` (`pageMove`, `scrollBehavior`) hold the rest.          |
| `@/lib/limits`           | `resolveLimits`, `textLimitError`, `fileLimitError`, `admitFiles`: the checks behind `useInputLimits`, for code that is not a component.                                                                                                                                                                                                              |
| `@/lib/sanitize`         | `sanitizeHtml` (browser). Prefer `<SafeHtml>`.                                                                                                                                                                                                                                                                                                        |
| `@/lib/hash-state`       | Low-level URL-hash helpers. Shells use them for you.                                                                                                                                                                                                                                                                                                  |
| `@/lib/vendor/pdfjs`     | `openPdf(bytes, { password })`, `loadPdfJs`.                                                                                                                                                                                                                                                                                                          |
| `@/lib/vendor/qpdf`      | `runQpdf({ args, input, password, signal, onProgress })` with `args` from `encrypt({ userPassword, ownerPassword, bits: 256, permissions })`, `decrypt({ password })` or `check()`; `ALL_PERMISSIONS`.                                                                                                                                                |
| `@/lib/vendor/tesseract` | `createOcrWorker({ onProgress })`.                                                                                                                                                                                                                                                                                                                    |
| `@/lib/vendor/mp3`       | `encodeMp3({ channels, sampleRate, bitrateKbps \| quality, signal, onProgress })` resolves to the MP3 file's bytes; `mp3Settings`, `MP3_SAMPLE_RATES`, `mp3Bitrates`. LAME, LGPL: never import its package.                                                                                                                                           |
| `@/lib/vendor/heif`      | `decodeHeif(bytes, { primaryOnly, maxPixels, signal })` resolves to `{ width, height, data, primary, alpha }[]`, the primary first, upright; `HEIF_MAX_PIXELS`. libheif, LGPL: never import its package.                                                                                                                                              |

Server-side and build-time only, never imported by a tool's client code: `@/lib/tool` (the contract
types, `defineTool` and validation; `meta.ts` imports `defineTool` from it) and `@/lib/file-kinds`
(the table of file kinds behind `accepts` and `produces`; read it to find a kind's id).

`@/lib/storage`, `@/lib/search` and `@/lib/cx` exist too; tools rarely need them (`cx` joins class
names).

## Design tokens

Colors are semantic tokens defined in `src/app/globals.css`, each with a light and a dark value.
Tailwind's default palette is disabled on purpose.

| Token (use as `bg-…`, `text-…`, `border-…`) | Meaning                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `canvas`                                    | Page background.                                                                       |
| `surface`                                   | Panels, inputs, cards.                                                                 |
| `sunken`                                    | Wells: code blocks, pane headers, track backgrounds.                                   |
| `line`, `line-strong`                       | Hairline dividers and decorative borders.                                              |
| `field`                                     | Borders of form controls (meets 3:1 contrast).                                         |
| `ink`, `ink-soft`, `ink-faint`              | Primary, secondary and tertiary text. All pass AA on `canvas`, `surface` and `sunken`. |
| `accent`, `accent-strong`, `on-accent`      | Primary action fill, its hover, and text on it.                                        |
| `accent-soft`, `accent-line`, `accent-text` | Tinted background, its border, and accent-colored text.                                |
| `ok`, `warn`, `danger` (+ `-soft`)          | Status colors for text/icons, and their tinted backgrounds.                            |
| `mark-hit`, `mark-add`, `mark-remove`       | Highlight backgrounds for matches and diffs.                                           |

The light neutrals are paper rather than screen grey: `canvas`, `sunken`, `line`, `line-strong` and
`field` carry a trace of warmth (hue 90) under blue-black ink, so the teal accent is the one colour
on a page. Only hue and chroma differ from a plain grey, never lightness, so every contrast figure
holds. The light `canvas` is also the browser bar colour (`src/site/theme-color.ts`) and the
manifest's background: change the three together.

Elevation has three steps, and a surface takes the one that says what it is:

| Class (`shadow-…`)  | For                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------- |
| `shadow-lift`       | A thing resting on the page: a pane, a card, a button, a chip, a grid of cells.         |
| `shadow-raise`      | The one surface a page is about: the home page's hero.                                  |
| `shadow-pop`        | What floats over the page: the palette, a menu, a sheet.                                |
| `shadow-cap`        | The foot of a keycap (`Kbd`).                                                           |
| `inset-shadow-well` | What is cut into a surface: a field, a segmented control's track, a progress track.     |
| `inset-shadow-lit`  | The lit top edge of a raised surface. Visible in the dark theme, where shadows are not. |
| `inset-shadow-key`  | The lit top and shaded foot of a filled (primary) button.                               |

The `shadow-*` and `inset-shadow-*` classes combine on one element. `Button`, `Pane`, `Card` and
the controls already carry theirs; a custom layout needs them only for a surface of its own. A flat
hairline box is still right for something inside a pane: elevation does not nest.

Other conventions: radii `rounded-sm` / `rounded-md` (controls) / `rounded-lg` (panes); the
`label-caps` class for small uppercase mono labels; `tabular` for aligned numerals; `font-mono` for
code, ids and figures; `scrollbar-slim` on scroll regions; `checker` behind transparent previews;
`grid-ruled` with `gap-px` and a `border-line` frame for a grid of cells ruled by hairlines (each
cell draws its own line, so the empty cells of a short last row stay clear). The `touch:` variant
applies on a touch screen with no hover and a coarse pointer: hide keyboard shortcut hints there
(`touch:hidden`) and give icon buttons 44 px (`touch:size-11`). `go-arrow` on a link drawn as a cell
gives it a small chevron under the pointer or the keyboard, from the stylesheet alone.

## Motion

Motion has one job here: to make cause and effect obvious, so the site feels quick and calm. Nobody
waits for an animation, nothing moves while someone is working, and the page never jumps. Precise,
quick and quiet, the way a good native app moves. Nothing bounces, and nothing decorative repeats.

The tokens are in `src/app/globals.css`; `src/lib/motion.test.ts` reads the stylesheet and every
component and fails when a rule below is broken.

### Tokens

| Token              | Value  | Use                                                                        |
| ------------------ | ------ | -------------------------------------------------------------------------- |
| `--motion-instant` | 80 ms  | Feedback under the finger or pointer: a press, a hover shade.              |
| `--motion-quick`   | 120 ms | Anything leaving, and small changes of state.                              |
| `--motion-short`   | 180 ms | Small things arriving or moving: a row, a thumb, the page cross-fade.      |
| `--motion-long`    | 260 ms | A larger surface arriving: the palette, a panel.                           |
| `--motion-linger`  | 600 ms | The fade of a "this just changed" mark. Nothing ever waits for it.         |
| `--motion-enter`   | curve  | Arriving: fast at first, settling gently. `ease-enter`.                    |
| `--motion-exit`    | curve  | Leaving: gathers speed and goes. `ease-exit`.                              |
| `--motion-move`    | curve  | From one place on screen to another, or one state to another. `ease-move`. |
| `--motion-shift`   | 6 px   | How far a small thing travels as it arrives.                               |
| `--motion-grow`    | 0.96   | The scale a surface starts from.                                           |
| `--motion-press`   | 0.97   | A button under the finger; `--motion-press-small` (0.92) for icon buttons. |

No curve overshoots. `src/lib/motion-flip.ts` holds the same figures (`DURATION`, `EASING`) for
script, beside the moves that use them; a module every page carries writes its one time out and a
test holds it to the token (`SINK_MS` in `toast.tsx`, `STRIP_SETTLE_MS` for the category strip).

### What to use

| For                                                    | Use                                                                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A colour that answers hover, focus or selection        | the `shade` class                                                                                                                                                                     |
| A control that gives when pressed                      | `press` (or `press-small`); `Button` and `IconButton` have it                                                                                                                         |
| A part moving between two states of its control        | `glide` (a switch thumb, a chevron), with the `translate-*`, `rotate-*` or `scale-*` utilities                                                                                        |
| Something small arriving                               | `animate-rise` (fades in, rising 6 px) or `animate-fade`                                                                                                                              |
| A surface opening                                      | `animate-pop-in`, with `origin-*` or a `transform-origin` set to where it was called from                                                                                             |
| The same surface closing                               | `animate-pop-out`; a toast uses `animate-sink`. Remove the element when it ends. A `<dialog>` is closed at once and a copy fades: `moves()?.fadeAway(dialog, box, { shrink: true })`  |
| A menu or popover                                      | the same `animate-pop-in`, from the corner nearest its button (`origin-top-right`); it is unmounted when closed, which is quicker than any fade. The result bar's Save menu does this |
| An answer arriving in the page                         | `animate-answer` on the panel and `animate-row` on each row after it (the home hero and the file launcher); a sheet from the bottom edge of a phone uses `animate-sheet`              |
| A row arriving in, leaving or changing place in a list | `useListMotion()` on the list, `data-row` and `animate-row-in` on each row                                                                                                            |
| One highlight shared by a set of choices               | `useSlidingThumb(value)`; `Segmented` has it                                                                                                                                          |
| Progress                                               | `<ProgressBar>`: smooth, never backwards, a still form when motion is off                                                                                                             |
| "Done"                                                 | `<DrawnCheck>`: a check that draws itself once                                                                                                                                        |
| A figure that has just changed                         | `<ChangeMark value>` in a `relative isolate` parent; `<Readout marksChanges>` does it for stats                                                                                       |
| Moving to another page                                 | nothing: `Link` from `@/site/Link` marks the navigation and the layout cross-fades the page                                                                                           |
| A notice that arrives                                  | `<Notice role="status">` or `role="alert"`: it fades in. Static guidance does not move                                                                                                |
| Anything script has to move                            | `readyToMove()` when a move becomes likely, then `moves()?.playFrom(…)`, `slideBy`, `fadeAway` (`@/lib/motion-moves`); `scrollBehavior()` from `@/lib/motion-nav` for scrolling       |

### Rules

1. **Only `transform` and `opacity` move.** Colours may change (`shade`). A check mark may draw
   its own stroke. Never transition or animate anything that lays the page out again: width,
   height, position, margin, padding. When a thing must end up somewhere else, change the layout
   at once and play the difference with `transform` (`playFrom`, `slideBy`).
2. **Nothing waits for an animation.** The action happens first: the dialog is closed, the row is
   removed, the figure is replaced. What moves afterwards is decoration on a state that is already
   true, and it never blocks a click or a key.
3. **Leaving is quicker than arriving.** Arrivals take `--motion-short` or `--motion-long` with
   `ease-enter`; departures take `--motion-quick` with `ease-exit`.
4. **Nothing on the path of a job runs longer than 300 ms.** Only a mark that fades after the
   fact uses `--motion-linger`.
5. **One thing moves at a time.** When the page is about to change, a surface closes without its
   fade (the palette does when a result is chosen); when two things follow from one action, run
   them in turn.
6. **Interruptible.** A second action never queues behind the first one's animation. The script
   helpers take over a move in flight from where it has got to.
7. **Nothing on a first load, and nothing on a loop.** A page opens still: nothing animates
   because it loaded. Content that arrives late (the tool's code, a visitor's own favorites) fades
   in once, into space kept for it. The only loops are the three that show work in progress: the
   spinner, the skeleton and the bar of unknown length.
8. **Motion never carries meaning alone.** Whatever it shows is also in the words or the state:
   "Copied", `aria-pressed`, a status region.
9. **Times and curves come from the tokens.** No `duration-150`, no `ease-in-out`, no keyframes
   of your own in shared code. If the system lacks something, add it to the system.
10. **CSS first, no animation library**, and no script on a page that has nothing moving on it.

### Reduced motion

The system setting (`prefers-reduced-motion: reduce`) and the switch in Settings (`data-motion=
"reduce"` on `<html>`) do the same thing: **every animation and transition becomes instant**, loops
stop and scrolling jumps. Settings promises that the switch turns motion off, so there is no
"gentler" version. This is done once, in the base layer of the stylesheet, for every element, its
`::before`, `::after` and `::backdrop`, and for the view-transition parts; you do not write
`motion-reduce:` variants.

Three things need more than that, and have it:

- **Script.** `motionAllowed()` is false under either setting. The moves in
  `src/lib/motion-flip.ts` check it, and with motion off they are not even downloaded; a test
  fails if shared code calls `element.animate`, scrolls smoothly or marks a page move without
  going through these modules.
- **Loops.** A loop cut to one instant run can be left looking broken, so a loop defined in the
  stylesheet states its still form under both settings. The bar of unknown length becomes a full,
  hatched bar.
- **The page move.** A link marks its navigation as a page move only when motion is allowed, so
  with motion off no view transition is started at all.

### Moving between pages

`src/app/layout.tsx` wraps `<main>` in React's `<ViewTransition>` with
`update={{ 'page-move': 'page-move', default: 'none' }}`: it answers to a navigation that carries
the `page-move` type and to nothing else, so a tool redrawing itself in a transition does not
cross-fade the page. `Link` adds the type; code that navigates itself writes
`router.push(href, pageMove())`. The browser needs the View Transitions API; without it the page
simply changes. Back and Forward do not animate (the framework leaves them alone so scroll and
form state are restored), and nothing runs on a first load.

- **The page fades; it does not travel.** A new page opens at its top, so a page that had been
  scrolled would have to slide the whole way there. The page's group is therefore not animated,
  and a scrolled page is cut while the new one fades in (`data-page-move="cut"` on `<html>`, set
  by `notePageMove()` as the move starts).
- **The header holds still.** It is named `site-header` and does not animate.
- **A tool's title is carried from its card to its page.** `ToolList` and `ToolPage` name the
  title, and a card's link adds a second type, `title-move` (`<Link carriesTitle>`). The title
  travels only in a move that carries that type, so two pages that list the same tool do not trade
  titles, and a list on a tool's own page passes `carriesTitles={false}`.

Do not give anything else a `view-transition-name` without measuring it: a named element is
skipped by clicks for the length of the transition, and every named pair is one more thing moving.

### Cost

Motion is CSS first, and what is not CSS is fetched late. The bundler ships a module whole, so the
script is split by who needs it: `@/lib/motion` is the little every page carries (whether motion
is allowed, the page-move marks); `@/lib/motion-nav` is for code that navigates or scrolls;
`@/lib/motion-moves` fetches `motion-flip.ts`, the moves script makes itself, when one first
becomes likely (a pointer arrives on a segmented control, a list gets rows, the palette opens).
`moves()` is null until then: a move that is not ready is skipped, never waited for.

What a hook keeps on the page is a ref and a call: the work is in `motion-flip.ts`.
`useListMotion` hands its list to `followRows`, which remembers where the rows are and plays the
difference (and is told the moment it arrives, so the first change is played too);
`useSlidingThumb` hands its group to `slideThumb`. The kit's moving parts are one module each
(`marks.tsx`, `ChangeMark.tsx`, `list-motion.ts`, `sliding-thumb.ts`, `ProgressBar.tsx`), and the
palette's motion lives in its lazily loaded results panel. Keep it that way: what the system costs
is recorded in `page-weight.config.json`, and the home page has very little room.

`e2e/motion.spec.ts` measures the larger surfaces (the palette, the page move, a list changing) in
Chromium with the processor slowed four times: no long task while they run, and no stall of three
frames or more. Run it after changing any of them.
