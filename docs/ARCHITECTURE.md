# Architecture

A fully static site: `pnpm build` writes plain files to `out/`, and nothing runs on a server. Every
tool is client-side code that the browser downloads on demand, and a service worker keeps what a
person has opened working with no connection.

## Stack

| Piece        | Choice                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Framework    | Next.js 16, App Router, `output: 'export'` (static), Turbopack                                      |
| Language     | TypeScript 6, `strict` plus `noUncheckedIndexedAccess`                                              |
| Styling      | Tailwind CSS v4, semantic tokens only (default palette disabled)                                    |
| Unit tests   | Vitest (Node; jsdom per file when needed)                                                           |
| End-to-end   | Playwright + axe in Chromium, WebKit and Firefox, against the static export with production headers |
| Lint, format | ESLint 9 (flat config), Prettier                                                                    |
| Packages     | pnpm, Node 24                                                                                       |
| Hosting      | Any static host. `vercel.json` carries the security headers for Vercel.                             |

## Layout

```
src/
  site.config.ts        name, tagline, URL, indexing switch: the only place the name appears
  content/              categories (fixed ids), tools by use, search synonyms, "not here yet" list
  lib/                  framework-free helpers; lib/vendor/ wraps the self-hosted wasm engines
  engines/<family>/     logic several tools share          -> import from '@/engines/<family>'
  strings/              the words of shared code: shells, the kit, the site chrome
  ui/                   the component kit and hooks        -> import from '@/ui'
  ui/<area>/            a shared component with a job of its own -> '@/ui/<area>'
  shells/               one shell per interaction pattern  -> import from '@/shells'
  site/                 site chrome: header, search, tool page, registry. Not for tools.
  sw/sw.js              the service worker, plain JavaScript, not bundled
  app/                  routes
  tools/<category>/<slug>/   one folder per route: a tool, or a preset of one
  generated/            output of the registry and licence generators (gitignored)
scripts/                generate-registry, generate-licenses, copy-vendor, new-tool, tool-check, serve, dev,
                        build-offline, page-weight, plan-status, plan-slice,
                        guard-tool-branch, ci-shards; shared code in scripts/lib/;
                        the project's own lint rule in scripts/eslint/
scripts/licenses/       the licence policy, the gate and the report behind /licenses/
third-party/            source records and licence texts of the vendored engines
vendor/                 the one dependency installed from a committed tarball (xlsx)
vendor-manifest.json    size and SHA-256 of every file under public/vendor/
e2e/                    Playwright specs shared by the whole site (a tool's own is tool.e2e.ts)
planning/               the build plan: data and notes, never shipped (planning/README.md)
page-weight.config.json the JavaScript budgets enforced by `pnpm weight`
public/vendor/          engine assets copied from node_modules (gitignored)
public/notices/         one licence notice per package, generated (gitignored)
```

### Layers

Code depends downwards only. ESLint enforces every line of this table (`eslint.config.mjs`), and
`scripts/boundaries.test.mjs` runs the real configuration against sample imports, so opening a
boundary by accident fails a test. For tools and engines the rules cover `import()` as well as
static imports, refuse any path with a `..` segment, and require `import()` to name a plain string.

| Layer                       | May import                                                                         | Never                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `src/tools/<c>/<s>/`        | its own folder, `@/ui`, `@/ui/<area>`, `@/shells`, `@/lib/*`, `@/engines/<family>` | another tool, the site, `@/strings`, an engine's or area's inner files |
| …its `logic.ts`, workers    | the same, minus React, `@/ui` and `@/shells`                                       |                                                                        |
| `src/shells/`               | `@/ui`, `@/ui/<area>`, `@/lib/*`, `@/engines/*`, `@/strings/*`                     | a tool, the site                                                       |
| `src/ui/`, `src/ui/<area>/` | the kit, `@/lib/*`, `@/engines/*`, `@/strings/*`                                   | a shell, a tool, the site                                              |
| `src/engines/<family>/`     | its own folder, `@/lib/*`, other engines by family                                 | React, the kit, a shell, a tool, the site, `@/strings`                 |
| `src/lib/`                  | itself, `@/strings/*`, `@/content` (types and ids)                                 | everything above                                                       |
| `src/site/`, `src/app/`     | anything except a tool's code (tools arrive through the generated hosts)           |                                                                        |

Two kinds of shared code were added for the tool contract, and they are where shared work goes:

- **Engines** (`src/engines/<family>/`): logic that several tools need, with no interface. One
  public file (`index.ts`), tests beside it, its messages in its own `strings.ts`. Framework-free,
  lazily loading anything heavy, and never aware of which tools use it. `base64` and `csv` are the
  worked examples.
- **UI areas** (`src/ui/<area>/`): a shared component with a job and weight of its own (a page
  grid, a data grid, charts). Imported by name, never re-exported from `@/ui`, so only the tools
  that use an area pay for it. `pdf-pages` (the page thumbnail grid behind the page organizer, on
  the page model in `@/engines/pdf-pages`) is the worked example; `docs/SHELLS.md` has the rule.

The project declares itself free of import-time side effects (`"sideEffects"` in `package.json`,
stylesheets excepted). That is what lets the bundler leave out of a page the shells and components
it does not use, although every tool imports them from one barrel. The consequence: nothing may be
imported only for what it does when it loads. A test fails if such an import appears.

## The registry

`scripts/generate-registry.mjs` scans `src/tools/*/*/` and writes three things into
`src/generated/`:

- `registry.ts`: imports every `meta.ts`. Used by server components, the sitemap, the search index
  route and tests.
- `hosts/<category>.tsx`: one client module per category, mapping each slug to
  `() => import('@/tools/<category>/<slug>/Tool')`. A preset's slug maps to its **host's** `Tool`,
  wherever the host lives.
- `preset-fields.ts`: the `fields` of every tool that hosts a preset, imported from its
  `options.ts`, so preset values can be checked. Server and tests only.

A folder is a **tool** (`meta.ts`, `logic.ts`, `logic.test.ts`, `Tool.tsx`) or a **preset**
(`meta.ts` alone, declaring `preset: { of, values }`). The generator tells them apart by how
`meta.ts` spells `preset`, without running it, and refuses a preset that holds other files, points
at a missing tool or at another preset, or whose host has no `options.ts`.

It runs before `dev`, `build`, `lint`, `typecheck` and `test`, and in watch mode during `pnpm dev`.
Its output is never committed. That is the property that lets many tool branches merge without
conflicts: adding a tool creates files in one new folder and changes nothing else.

The generator only looks at folder structure. The _content_ of each `meta.ts` is validated by
`validateToolMeta`, and a preset against its host by `validatePreset` (both in `src/lib/tool.ts`).
They run in `src/site/registry.test.ts` and again when the registry module loads during a
production build, so a bad meta fails the build rather than a page.

`src/site/registry.ts` then hands out **resolved** tools: a preset with its host's flags, steps,
related tools and limits filled in. Pages, the sitemap, the search index, related-tool lists and
the smoke suite treat every route alike and need no knowledge of presets. A preset is a page of its
own in all of them, with its own title and copy.

## The tool contract

`src/lib/tool.ts` is the contract every `meta.ts` fulfils. `docs/ADDING_A_TOOL.md` is its prose;
the types are the reference.

| Field                 | Says                                                           | Read by                                                                                   |
| --------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| copy                  | title, description, intro, keywords, FAQ, how it works         | the tool page, listings, search, JSON-LD                                                  |
| `preset`              | this route is `of` another tool, starting from `values`        | the generator (which code to load), the tool page (starting values), validation           |
| `accepts`, `produces` | the file kinds and pasted text a tool takes, and what it makes | the shells (file types, counts); the file launcher (who is offered a file, in what order) |
| `limits`              | how much input the tool takes                                  | the shells, `useInputLimits` (refusal before anything is read)                            |
| `flags`               | heavy, worker, isolation; network, sandbox, persists           | the tool page (what it tells the visitor), validation of the copy, platform enforcement   |

File kinds are tokens over one table, `src/lib/file-kinds.ts` (about a hundred kinds with their
MIME types, aliases and extensions, plus the file and text signals the launcher will detect). The
table is large and stays on the server: the tool page expands a tool's `accepts.kinds` into the
list a file input understands and hands that to the browser.

**What the page tells the tool.** `ToolPage` (a server component) builds a small plain object from
the resolved meta, the `ToolRuntime`: the route's id and title, the id of the host whose code is
running, a preset's starting values, the expanded file types with the file counts, and the limits.
The category host puts it in a React context around the tool. Shells and the hooks
`useFieldValues`, `useInputLimits` and `useToolRuntime` read it, so a tool never names its own id
and never repeats in code what its meta declares. A file handed over by the launcher arrives
through the same shells and the same `Dropzone` (see "Files first"); tools did not change for it.

**Flags that are exceptions.** `network`, `sandbox` and `persists` mark the three kinds of tool
that cannot keep one of the privacy rules. Today they are defined, validated (a `network` tool's
copy may not claim it works offline, a `persists` tool's may not claim nothing is stored) and
stated on the tool page. The mechanisms they oblige a tool to use (a request helper with its CSP
carve-out, an isolated frame, a document store that Settings can erase) are platform work; lint
still forbids `fetch` and `eval` in every tool until they exist.

## Strings

Every word the interface shows is looked up in a table declared with `defineStrings`
(`src/lib/strings.ts`): `s.direction`, `s.pageOf(3, 10)`. English is the only language. The
mechanism is there so that a translation can be added later without editing the tools again.

- **Where the words are.** A tool: `strings.ts` in its folder (namespace: the tool's id) and the
  page copy in `meta.ts`. An engine: its own `strings.ts` (`engines/<family>`). Shared code: the
  catalogue in `src/strings/`, one small module per shell, for the kit, and per area of the site
  chrome, so a page's JavaScript carries only the tables it shows.
- **Typed.** A table is typed from its English: a missing key or a wrong argument does not compile.
  A sentence with a value in it is a function, so each language orders its own words.
- **Enforced.** `scripts/eslint/no-hardcoded-strings.mjs` flags text written into tools, engines,
  shells, the kit, the library and the site chrome. Tests check that every table has a namespace
  of its own and that a tool's is its id. Not covered: `meta.ts` (already data), the About and
  Privacy pages (long documents, to be translated as whole pages), messages for tool authors.
- **Light.** No message parser and no runtime beyond a property read: `defineStrings` returns an
  object whose properties look up a replacement and fall back to the English.
- **Adding a language later.** (1) Add it to `LOCALES`. (2) For each namespace, a file of
  replacements (`strings.<locale>.ts` beside each `strings.ts`, `meta.<locale>.ts` beside each
  `meta.ts`), typed as `Translation<typeof s>` so a stale key fails to compile. (3) The generator
  emits the locale's routes (`/<locale>/<category>/<slug>/`) and, in each category host, a loader
  that registers the tool's replacements before importing it. (4) The locale's layout calls
  `setLocale` before anything renders. Client code then needs nothing else: tables resolve when a
  string is read. Server components must not rely on one current language, because the static
  build renders many pages in one process: they take `stringsFor(table, locale)`. None of this
  touches a tool's `Tool.tsx` or `logic.ts`.

## Routes

| Route                                                                           | Source                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `/`                                                                             | `app/page.tsx`                                                      |
| `/<category>/`                                                                  | `app/<category>/page.tsx` → `site/CategoryPage.tsx`                 |
| `/<category>/<slug>/`                                                           | `app/<category>/[slug]/page.tsx` → `site/ToolPage.tsx`              |
| `/favorites/`, `/recent/`, `/settings/`, `/privacy/`, `/about/`                 | `app/*/page.tsx`; titles and descriptions in `site/static-pages.ts` |
| `/terms/`, `/contact/`, `/methodology/`                                         | `app/*/page.tsx`, long-form pages linked from the footer            |
| `/offline/`                                                                     | `app/offline/page.tsx`; also shown for unsaved pages offline        |
| `/licenses/`                                                                    | `app/licenses/page.tsx`, from `generated/licenses.ts`               |
| `/notices/*.txt`, `/vendor/**`                                                  | static files written by the generators into `public/`               |
| `/sw.js`                                                                        | written into `out/` by `scripts/build-offline.mjs`                  |
| 404                                                                             | `app/not-found.tsx` → `out/404.html`                                |
| `/search-index.json`, `/file-index.json`, `/file-routes.json`, `/og.png`, icons | `app/*/route.ts(x)`, prerendered to files                           |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`                          | `app/sitemap.ts`, `robots.ts`, `manifest.ts`                        |

There are twelve small `app/<category>/` folders rather than one `[category]` route. Each tool route
imports only its own category's host, so a tool page carries a loader map for roughly fifty
siblings, not for six hundred tools. The category ids are fixed, so these files never change.

A static export cannot build a dynamic route with no pages, so **every category must contain at
least one tool** (a test asserts this).

## Search results and trust

The owner holds every site to a launch standard: legal and contact pages, a methodology that
cites public standards, structured data, and titles and descriptions search results show in full.
What enforces it here:

- **Ranges.** A page title is 30 to 65 characters and a meta description 100 to 160
  (`src/lib/page-copy.ts`). Tool pages build their title with `toolDocumentTitle`, which adds the
  category's `label` when a title is short; categories have a `pageTitle`; every other page takes
  its title, description and breadcrumb name from `src/site/static-pages.ts`. `pnpm test` checks
  them all with the configured site name, the registry refuses a tool whose page title is out of
  range, and `pageMetadata` stops the production build on any page that is.
- **The whole export.** `scripts/site-health.mjs` runs last in `pnpm build` and reads every page in
  `out/`: a visible `<h1>`, the two ranges, a canonical link to the page itself, JSON-LD that
  parses, `BreadcrumbList` on every page but home, the home page's `Organization` publisher and
  server-rendered table, the trust pages (`/about/`, `/privacy/`, `/terms/`, `/contact/`,
  `/methodology/`) present and free of vendor names, at least four external sources cited on
  `/methodology/`, no invented person as author and no parent company in a footer. Run it alone
  with `pnpm site-health` after a build.
- **Copy.** The trust pages describe only what the code does. The contact address is `hello@` on
  the configured domain (`contactEmail()`), never typed into a page.
- **Product cohesion.** The standard asks whether routes should share state in one workspace. The
  answer here is no: each tool is a one-shot job with its own inputs, and results are used on the
  spot. Tools link to related tools instead (`relatedTools` in `src/site/registry.ts`); there is no
  workspace shell. Revisit this if tools start consuming each other's output.

The sitemap (`app/sitemap.ts`) is the owner's file and lists `/about/` and `/privacy/` only by
hand; the newer pages appear in it once the owner adds them.

## How a tool page loads

1. The HTML is prerendered: header, title, description, the explanatory copy from `meta.ts`,
   related tools and JSON-LD. This is what search engines and first paint see. A preset route
   prerenders its own copy.
2. The category host mounts after hydration and `import()`s the one tool (for a preset, its
   host's), inside the runtime context described above. Until it arrives a skeleton is shown; if
   it fails, an error boundary offers a retry.
3. The tool renders on the client only. It can use browser APIs freely and cannot cause hydration
   mismatches.
4. Heavy libraries and engines load later still, when the tool first needs them.

`[data-tool-ready]` appears in the DOM once the tool has mounted; the smoke test waits for it. The
tool's section carries `data-tool` (the route's id) and `data-tool-host` (the id of the code that
is running).

## Keeping pages light as the registry grows

- Server components read the full registry; client components never import it. Anything a client
  component needs arrives as props or is fetched on demand.
- The home page shows categories with counts and the first twelve of a curated list
  (`content/popular.ts`); its size does not depend on how many tools exist. Category pages grow only
  by their own list.
- A category page (`site/CategoryPage.tsx`) and the directory at `/tools/` are HTML from the server
  with no script of their own. A category's own tools are cards, sorted into three to six task
  groups (`content/category-groups.ts`) with a bar of plain anchors to jump between them. Its
  preset routes are not cards: they are small links in one "Quick shortcuts" section (`#presets`),
  gathered under the tool each one opens (`presetShelvesInCategory`), and a strip of the same links
  under each category at `/tools/`. Every route is still a link in the HTML of both pages and an
  entry in their JSON-LD: `toolsInCategory` and `allTools` keep returning presets, and
  `primaryToolsInCategory` and `presetToolsInCategory` are the two halves. A new tool appears under
  "More tools" until it is given a group; `content/category-groups.test.ts` fails until then, so the
  integrator adds it when the tool is merged, as with `content/popular.ts`.
- Search loads nothing until it is used. Opening the palette or focusing the home search fetches
  `/search-index.json` (one compact row per tool) and the matching code in parallel. The palette's
  window and search field are part of every page (`site/PaletteMount.tsx`), opened synchronously
  inside the tap or key press so an iPhone raises its keyboard and nothing typed is lost; its
  results (`site/CommandPalette.tsx`) are lazy. Closing gives focus back to what opened it. Its
  shortcuts (Ctrl/Cmd+K and `/`) work from first paint: the boot script in `<head>` remembers a
  shortcut pressed before the app has hydrated, and what is typed after it, and the app opens the
  palette with that text as soon as it takes over, unless the visitor has since pressed Escape or
  moved into a field (`site/palette-shortcut.ts`).
- Favorites and recents store `{ id, title }` in `localStorage`, so they render without the index.
- Links fetch nothing until someone points at them. The framework's own `<Link>` prefetches every
  link the moment it is visible: three requests each, which came to 59 to 80 requests per page
  view here and would be hundreds on a full category page. `src/site/Link.tsx` is the one link the
  site uses (lint forbids importing `next/link` elsewhere); it prefetches on pointer-over or touch.
  A page view is now 11 to 15 requests.
- Client components in the site chrome take icons and category colours as props from the server
  component that renders them. An icon rendered on the server arrives as plain SVG, so neither the
  icon library nor the category copy is in the JavaScript that every page downloads.

## Page weight

`pnpm weight` (`scripts/page-weight.mjs`, the last step of `pnpm check`, and run in CI on both
builds) measures, from `out/`, the JavaScript each page names: every `<script src>` in the page's
HTML, plus, on a tool page, the chunks the tool host loads as soon as it mounts. Figures are gzip at
level 9 in KB of 1024 bytes. Not counted: `nomodule` polyfills (no supported browser fetches them),
code a tool imports on first use, CSS and fonts.

Reading the build cannot tell an `import()` that waits for a click from one that runs as soon as the
page mounts (in an effect, or to compute the output shown on load), nor see a worker or engine
started on load. So the smoke test (`e2e/smoke.spec.ts`, at desktop width) also counts every
same-origin script the browser fetched on each page before any interaction and holds that to the
same budgets (`checkLoaded` in `scripts/page-weight.mjs`). A page that really must load more on
arrival gets an entry under `exceptions` in `page-weight.config.json`, with the measurement and the
reason; the password generator has one, for the strength checker that scores the password shown
on load.

The budgets are in `page-weight.config.json`, with the measurements they were set from:

| Kind of page         | Measured (production build) | Budget                                 |
| -------------------- | --------------------------- | -------------------------------------- |
| Home                 | 147.6 KB                    | 149 KB                                 |
| Category             | 146.7 KB                    | 148 KB                                 |
| Shared by every page | 145.5 KB                    | 147 KB                                 |
| Other pages          | up to 153.8 KB (settings)   | 155 KB                                 |
| Tool, in total       | 162.2 to 178.0 KB           | 187 KB + 48 bytes per tool in category |
| Tool, its own code   | 16.2 to 32.6 KB             | 42 KB + 48 bytes per tool in category  |

About 134 KB of the shared code is React and the framework, which leaves roughly 11 KB for the
whole site chrome, the strings mechanism, the page-view counter and offline support. A tool's
"own" weight is everything on its page beyond the shared code: the category's loader map (one
short entry per route, presets included, hence the per-tool allowance), the parts of the kit and
the one shell it uses, its string tables, and the tool itself. Keeping that under 42 KB is what
"heavy code is lazy" buys; a library imported at the top of `Tool.tsx` is the usual way to exceed
it. A preset page weighs what its host's page weighs: it loads the same code.

A page carries only the shell and the components its tool uses, because the bundler may drop what
is not referenced (see "Layers"). Before that was declared, every tool page carried all six shells
and the whole kit: about 9 KB more than today, even with the limits and string tables added since.

Finding a tool's chunks from the build output means reading the bundler's loader map, which is
done in one place, `scripts/lib/build-output.mjs`. It throws if the format stops matching, so a
framework upgrade that changes it fails the build rather than the budget or the offline support.

To see what is in a chunk: `pnpm exec next analyze --output`, then
`pnpm exec next analyze export --route /` for a module-by-module listing.

## Offline support

Opening a page saves it. Reloading or reopening it later works with no connection, and so does the
tool on it.

- **The worker.** `src/sw/sw.js` is a hand-written classic service worker with no dependencies.
  `scripts/build-offline.mjs`, the last step of `pnpm build`, writes it to `out/sw.js` with the
  build's configuration in front. It is registered in production builds only; in development it
  is not registered and any worker left over from a production build on the same port is removed.
- **What a page needs.** The same build step appends a comment to every page's HTML listing the
  chunks that page can load later: a tool and the libraries it imports on first use, its workers,
  the search panel and palette. The worker reads a page's needs out of the page's own HTML (its
  script, style and font tags, plus that comment), so a saved page and its list always come from
  the same build.
- **When things are saved.** The header reports each page that is opened (hard or in-app
  navigation) and the worker saves its HTML, its data for in-app navigation and every file it
  names. A few pages are saved when the worker installs so there is always somewhere to land: the
  home page, favorites, recent and `/offline/`.
- **Engines are never downloaded ahead of time.** Files under `/vendor/` are saved the first time
  a tool fetches them. `scripts/lib/engines.mjs` states, per engine, which files it always needs
  (fetched alongside on first use: for pdf.js that is its fonts and character maps, about 5 MB)
  and which are alternative builds of which a browser uses one (Tesseract's cores).
  An engine folder without a rule fails the build.
- **Requests.** HTML: network first, the saved copy if the network fails or stalls for 4 seconds,
  then the offline page. `/_next/static/`: cache first; the files are content-hashed and never
  change. `/vendor/`: cache first. Small root files (icons, manifest, search index): network
  first. Never touched: other origins, anything that is not a GET, range requests, `/_vercel/`,
  `/_reports/` (error reports and their chunk), and the files search engines read (`/robots.txt`, `/sitemap.xml` and the IndexNow key file).
  Those always come from the server and are never saved, so nothing the worker holds can stand in
  for them, online or offline.
- **Updates.** Every build produces a different `sw.js`. The new worker takes over immediately:
  it has no build-specific logic that could clash with an open tab, because HTML always comes from
  the network when there is one and a saved page only ever asks for the hashed files its own HTML
  names. On taking over it deletes hashed files that no saved page refers to. If an open tab from
  a replaced deployment asks for a script that is gone, the worker tells the page, which shows
  "A newer version of this site has been published" with a reload button. `sw.js` itself is
  served with `Cache-Control: no-cache` and registered with `updateViaCache: 'none'`.
- **What people see.** A strip under the header when the browser is offline; on a tool page,
  "Available offline" or, while an engine has not been downloaded yet, "Offline after first run",
  exactly as the worker reports for that page. An engine needed for only one kind of file
  (`onlyFor` in `scripts/lib/engines.mjs`: libheif, for HEIC) counts only on routes that take
  nothing else; elsewhere, opening such a file offline before the engine was ever saved says so in
  words and asks for one run online; `/offline/` lists what is saved; Settings can
  remove the copies. `/offline/` is a per-device page like favorites and recent: it carries
  `noindex` and is not in the sitemap.
- **Headers and the CSP.** Saved responses keep their headers, so a page served from the cache is
  still under the content security policy and the cross-origin policies. A test asserts it.

If it ever has to be switched off in a hurry: deploy an `sw.js` that calls
`self.registration.unregister()` and deletes the `offline-*` caches.

## Search

`src/lib/search.ts` is a dependency-free ranked matcher: whole-query title matches first, then
title words, a tool's `keywords`, its id, and its description. Every meaningful word typed must
match something. It tolerates prefixes, plurals, one or two typos, one swapped pair in a
three-letter word ("pfd"), titles typed without spaces, and site-wide synonyms from
`content/synonyms.ts`. It is unit tested, including a 700-entry timing test.

- **"X to Y".** When both ends of "to", "into" or "2" name a file kind ("mp4 to mp3", "jpg 2 png",
  "heic into jpg"), tools whose `accepts` takes X and whose `produces` makes Y (or Y's family) go
  first, if their job is converting (`accepts.intent` is `convert` or `extract`). The index carries
  each tool's kinds and the kind table's extensions, so the client never loads `file-kinds.ts`.
- **Ties.** Equally good matches are ordered by `content/popular.ts` (tools in order of use,
  refreshed by hand); the rank never lifts a weaker match over a better one. A preset sits just
  below its host unless the query names both ends of a conversion.
- **Never empty.** `src/site/search-answer.ts` turns an answer into rows: a "not here yet" row
  first when the query asks for something in `content/not-yet.ts` (delete an entry when its tool
  ships; a test fails while it names one that exists), the category a query names pinned, eight
  tools then "Show N more" in place, and, when no tool matches every word, the closest matches
  (one word dropped), the category they point at and "Browse all categories".
- **The measure is `e2e/search-phrases.json`**: things people type, each with the tools that must be
  in the first five results or the entry that must show. `src/site/search-phrases.test.ts` checks it
  against the registry and `e2e/search.spec.ts` against the built index. Queries are never recorded
  or sent anywhere; add a phrase to the table instead.

## The home page

The page opens with its heading and, directly under it, one surface, the hero. It is one card
drawn as what it is: a dashed well to drop into ("Drop anything", "We'll figure out what it is"),
holding a "Choose a file" button and, where the browser can read the clipboard, a "Paste" button
with its shortcut; a short list of formats, files and pasted text apart; the line that says files
stay on the device; and, docked under the well in the same card, the search field. Index tabs
along the card's top edge name the families of file. Whatever it is given, it answers in the same
place, directly underneath, in the page: no dialog, no navigation. Under it come the page's lead,
the visitor's own favorites and recent tools (only if there are any, from what the site already
keeps), the categories, the popular tools, the privacy promise, the table of what each category
does, and the questions.

| Piece                                  | Where                                                   | Loaded                          |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------- |
| The hero's markup, words and tabs      | `site/HomeHero.tsx`, `site/FileEntry.tsx` (`KindTabs`)  | HTML from the server            |
| Its field                              | `site/HomeSearch.tsx`                                   | the home page's script          |
| How it answers a drag                  | the `dragging` variant in `app/globals.css`             | CSS                             |
| What it says about the file being held | `site/file-drag-words.ts`                               | with the file layer, first drag |
| Tools for a query                      | `site/HomeSearchPanel.tsx`, into `#search-answer`       | first focus of the field        |
| A file and the tools that fit it       | `site/FileLauncher.tsx` (`inline`), into `#file-answer` | first file given                |
| The rows of both answers               | `site/answer-row.ts`                                    | with either                     |

- **Nothing in the hero waits for script.** Its text is painted from the server's HTML and its
  buttons are switched on by the listener every page carries (`data-file-open`, `data-file-paste`).
  The answers are drawn into two empty elements under it, found by id (`site/file-entry-ids.ts`), so
  the page's own script gained only the field's "clear" button and one event listener, and gave up
  more than that: the field's words and its class names are props from the server
  (`site/home-search-words.ts`), and the results put themselves in their place from the code that
  loads on first focus. The field is also on the not-found page, whose code every route carries, so
  this is on every page. Measure with `pnpm build && pnpm weight`: the home page has a budget of its
  own, and with page-view counting on it has little room.
- **Honest about the device and the formats.** On a touch screen, where nothing can be dragged in,
  the invitation reads "Open anything" and the shortcut beside "Paste" is not shown (the `touch`
  variant; both wordings are in the HTML). The formats listed in the well (`FILE_FORMATS`,
  `PASTE_FORMATS` in `strings/site/file-entry.ts`) are each held to a tool that declares it by
  `kind-tabs.test.ts`.
- **A drag is answered in CSS.** The listener only shows and hides the drop surface, as before. The
  `dragging` variant (`:root:has(#file-drop:not([hidden]))`) does the rest: the hero grows by a
  transform, its ring and wash fade in, its invitation gives way to the line about the file, its
  index tabs come up, and the rest of the page steps back. On the home page (`on-home`) the surface
  itself is only a frame around the window and one line at its foot, for a hero scrolled out of
  sight. A browser without `:has()` shows the surface as every other page does.
- **What is being held.** Before a drop a browser tells a page only the type it guessed for each
  file. `file-drag-words.ts` turns that into "A PDF. Drop it to see what you can do.", "3 images."
  or "4 files.", writes it into every `data-drop-kind` / `data-drop-hint` on the page and marks the
  `data-kind-tab` of the family. Where the type is withheld (Firefox for a real drag, a folder, an
  unknown extension) the words the page came with stay: they promise nothing about the kind.
- **The index tabs** (`site/kind-tabs.ts`) are one per family of file that some tool names in its
  `accepts`; "any file" (`*`) earns no tab. They are decoration (`aria-hidden`), worked out from the
  registry at build time, and `kind-tabs.test.ts` holds each to a real tool. On the hero they are
  centred and shown whole: the row wraps upward and only its first line is visible, so a family
  that does not fit is left out, never cut off at the edge.
- **One answer at a time.** A file given while a query is showing clears the query (the launcher
  announces itself on `window` as `site:file-answer`); a query typed while a file is answered puts
  the answer away, and the file waits under the header's chip like any closed launcher. Moving to
  another page puts the answer away too: it is never carried over as a dialog.
- **One visual language.** `answer-row.ts` is the row of both answers and of the palette: the best
  three as cards, the one Enter opens marked, the rest a plain list. The arrow keys move through
  the rows and Enter opens one, in both; a file's answer also takes 1 to 3, "/" for its filter and
  Escape to be put away.
- **Paste** is offered only where `navigator.clipboard.read` exists: the boot script marks the root
  `data-nopaste` otherwise and the buttons are not drawn. Ctrl/Cmd+V works everywhere regardless.
- **Motion.** Only transform and opacity move, nothing takes longer than `--motion-long` (260 ms),
  and both reduced-motion switches turn all of it off. Durations and curves are the site's motion
  tokens (`--motion-quick`, `--motion-short`, `--motion-long`, `--motion-enter`, `--motion-move`,
  `--motion-shift` in `app/globals.css`; the system is in `docs/SHELLS.md`, "Motion").
  `e2e/home-hero.spec.ts` ("motion") holds the hero to these rules, and `e2e/motion.spec.ts` the
  rest of the site.

`e2e/home-hero.spec.ts` covers every state at 390 by 844 and 1440 by 900 in every browser project:
at rest, a file over the window, a file answered, several files, a kind no tool is made for, a query,
a query with no match, pasted text, the keyboard and touch paths, the keyboard-up viewport and
reduced motion. With no connection: `e2e/offline.spec.ts`.

## Files first

Give the site a file on any page, by any route, and it shows the tools that fit that file, best
first; pick one and the file is already in it. Nothing is uploaded and nothing is stored.

| Piece                                   | Where                                                          | Loaded                                   |
| --------------------------------------- | -------------------------------------------------------------- | ---------------------------------------- |
| The listener: drop, paste, picker, key  | `site/FileLayer.tsx`; its markup is `site/FileEntry.tsx`       | every page (under 1 KB of script)        |
| Routing, folders, hand-off, header chip | `site/FileLayerRuntime.tsx`, `file-delivery.ts`, `file-set.ts` | first drag, paste, pick or hand-off link |
| The launcher                            | `site/FileLauncher.tsx`, `file-launcher-model.ts`              | first time a set of files is shown       |
| What a drop target says of what is held | `site/file-drag-words.ts`                                      | with the runtime                         |
| What a file is, and facts about it      | `lib/file-detect.ts`, `lib/file-facts.ts`                      | with the launcher                        |
| What pasted text is                     | `lib/paste-classify.ts`                                        | with the launcher                        |
| Who fits, in what order                 | `lib/file-rank.ts`, `lib/file-search.ts`, `/file-index.json`   | with the launcher; the index on demand   |
| Tokens, tabs, sharing-out               | `lib/handoff.ts`                                               | with the runtime                         |
| Where a page's files go                 | `lib/file-targets.ts`, `ui/file-target.ts` (in `Dropzone`)     | with any tool that has a file input      |

- **Where it answers.** On the home page, in the page under the hero (see "The home page"); on
  every other page in a dialog: a centred panel on a desktop, a sheet from the bottom on a phone,
  where Back closes it. It is the same component (`inline` or not) with the same rows, words and
  keys. The file layer chooses by whether the page has `#file-answer`.
- **The listener only captures.** A drop's files have to be read out of the event before it ends,
  and a picker has to open while the click is still a click; that much is in the script every page
  carries. The surface that covers the window during a drag, the hidden file input and the "Open a
  file" buttons are server-rendered HTML that the listener finds by id and by `data-file-open` /
  `data-file-paste`, so their words are in no script. Everything else arrives on first use.
- **Detection** reads the first and last 64 KiB of a file (plus a ZIP's table of contents, at most
  1 MiB): signatures, then inside ZIP containers, then a text sniff, then the extension, then the
  reported type. A name that disagrees with the contents is a `mismatch`, said once. Facts (pages,
  dimensions, rows, encoding) come from the same bytes; text of 5 MiB or less is read whole for
  exact counts. The browser is asked only what only it knows: whether it can decode HEIC, TIFF,
  JPEG XL or AVIF (once per format), and how long a recording runs.
- **The index.** `app/file-index.json/route.ts` writes one compact row per tool that declares
  `accepts`, from the registry, at build time. It carries a version; a page that reads another
  version refuses it, and rows that are malformed or from a category this build lacks are skipped,
  so a tab left open across a deployment degrades to "the tool list could not load" and never to a
  wrong offer. The service worker saves the file when it installs, with the search index.
- **Ranking** (`rankTools`) is pure and deterministic: who fits (counts, kinds, families, required
  pairings, no-op conversions dropped), then relevance, how exactly the tool names the kind,
  best-for, set fit, pairing, signals the tool is apt for, and the visitor's own favourites and
  recents (read from what the site already keeps; nothing new is stored). Tools that fit the file
  but not its state (`demoteWhen`: locked, undecodable) are listed apart. A tool with a file limit
  below the set is still offered, for the files it can take. The rule is pinned term by term in
  `src/lib/file-rank.test.ts`, on indexes made up for the purpose. `src/site/file-reach.test.ts`
  runs over the real registry: it proves that every tool that takes files is offered for its kinds,
  is found first by its title and has a way to receive that is wired up, and it holds the promises
  made to someone with a common file (a PDF is offered Compress, three are offered Merge, a locked
  one has the tools that cannot open it set apart, an unknown file still gets real options). Those
  promises name no order and no full list, on purpose: tool branches add tools every day and cannot
  edit a shared test, so a test that pinned today's three suggestions would fail on the next tool.
  For the same reason the end-to-end tests find the tool they need by its title
  (`findTool` in `e2e/file-support.ts`) and never by its place among the suggestions.
- **On a tool page** a drop or paste goes to that tool: to its registered file targets (every
  `Dropzone` and every shell's file input registers one), shared out in page order; failing that
  into a plain file input of its own; failing that, for a tool that declares text files and shows a
  text field, as text. What the tool does not take opens the launcher. So does a file given while
  the tool is mid-run (its drop area is switched off, which registers as `paused`): the launcher
  then says the tool is busy, not that it refuses the file, and keeps the file ready. The strip at
  the bottom of the drag surface, an "Open a file" button, and a file a drop area refused all ask
  for the launcher instead.
- **Hand-off.** A suggestion links to the tool's page with a 128-bit random token in the fragment.
  Followed inside the app, the new page claims the files from this page's memory. Opened in a new
  tab, the new page asks over a `BroadcastChannel` and the tab holding the files answers with the
  `File` objects. Loaded afresh with nobody to answer, the page says the files did not come through
  and offers to choose them again. The token is removed from the address at once.
- **Privacy, as tested.** Detection, ranking and hand-off make no request but the one for the
  site's own index. Nothing about a file (name, size, kind, content, or the token) is written to
  `localStorage`, `sessionStorage`, IndexedDB, the Cache API, a cookie, the address or
  `history.state`; the set of files lives in the page's memory and is dropped ten minutes after it
  was last touched. Page-view counting sees the tool's bare path. `e2e/file-launcher.spec.ts`
  ("privacy"), `src/site/file-set.test.ts` and `e2e/analytics.spec.ts` each fail if that changes.

**Not built yet, with the seam for each.** "Open with" for the installed app and the phone share
sheet enter through `give()` in `site/file-inbox.ts` like every other entry point. "Continue with"
(a tool's output offered to the next tool) is `offerFiles({ source: 'chain', from })` in
`lib/file-entry.ts`; the set already records `from` and the ranking already excludes it. A fix for
a blocked tool is computed (`blocked.fix`) and linked, but not chained. Recent files would be a
store of its own and is opt-in by the owner's decision: nothing is remembered today. The confirm
step before replacing the file a single-file tool already holds is not built: a drop on its page
replaces the file, as a drop on the tool's own area does.

**What automation cannot see** (check by hand before a release): a real drag from the desktop in
Chrome, Safari and Firefox, including a folder; a real Ctrl/Cmd+V of a file copied in the file
manager; the picker on an iPhone (Photos may hand over a converted copy: the launcher says what it
received); the bottom sheet under a thumb and with the virtual keyboard up; VoiceOver and NVDA
reading the launcher's announcement and rows; on the home page, the hero naming the file during a
real drag in Chrome and Safari (Firefox withholds the type until the drop), and the answer staying
in view above an iPhone's keyboard.

## Theming

Colors are CSS custom properties with light and dark values, exposed to Tailwind as semantic tokens
(`src/app/globals.css`). An inline script in `<head>` (`site/BootScript.tsx`) sets `data-theme` from
the saved preference or the system setting before first paint, so there is no flash. The same
script records how many rows of favorites and recents the visitor has, so the home page reserves
that space before hydration and does not jump.

## Security and privacy

`vercel.json` is the single source of the response headers. `scripts/serve.mjs` (used by the e2e
suite) and `next.config.ts` (in dev) both read it, so tests and development see what production
sees.

- **Content security policy.** `default-src 'self'`; `connect-src 'self' blob: data:`, so nothing a
  page does can send data to another origin; `'wasm-unsafe-eval'` for WebAssembly; `worker-src 'self'
blob:`; no `object`, no framing by other sites.
- **`script-src` includes `'unsafe-inline'`.** A static export has to: Next.js inlines its hydration
  data as script tags whose contents differ on every page, and without a server there is no
  per-request nonce. The policy still blocks every external script source and every outbound
  connection it governs (all but WebRTC, see the lint rules below), which is the property the
  privacy promise rests on.
- **Cross-origin policies, not isolation.** `Cross-Origin-Opener-Policy: same-origin` keeps other
  sites' windows away from the site's, and `Cross-Origin-Resource-Policy: same-origin` stops other
  sites embedding its files. There is no `Cross-Origin-Embedder-Policy`, so pages are not
  cross-origin isolated and `SharedArrayBuffer` is unavailable: the multi-threaded engine that
  needed it is gone, and nothing else does. Validation refuses `flags.needsIsolation` while this is
  so.
- **Lint rules** forbid `dangerouslySetInnerHTML` (outside three reviewed files) and `eval` and
  friends everywhere. Inside `src/tools` and `src/engines` they also forbid the browser's network
  APIs by name: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `RTCPeerConnection`,
  `webkitRTCPeerConnection` and `WebTransport`, bare or through `window`, `self` or `globalThis`;
  `sendBeacon` on any object; and `import()` or `import` of a URL (`scripts/boundaries.test.mjs`
  proves each). Lint reads names, so an alias (`const w = window; w.fetch(…)`) gets past it. The
  CSP is the guarantee for everything it governs; WebRTC is the exception it does not govern, and
  for `RTCPeerConnection` the lint rule is the only check.
- **Indexing is off by default.** Unless `NEXT_PUBLIC_ALLOW_INDEXING=true` at build time, every page
  carries `noindex` and `robots.txt` disallows everything. When it is on, `robots.txt` blocks
  nothing: the per-device pages (`/favorites/`, `/recent/`, `/settings/`) stay out of search through
  their own `noindex` tag, which a crawler can only read on a page it is allowed to fetch.
- **IndexNow key.** The 32-character `.txt` file in `public/` is the IndexNow ownership key: search
  engines fetch it to confirm that a URL submission came from this site. It is public by design.
  Deleting it makes every later submission with that key fail. Run
  `pnpm indexnow -- --site <url>` after a deploy to submit the sitemap URLs.

Dev differs from production in exactly two ways, both required by the dev server: `'unsafe-eval'`
and a websocket in the CSP. `output: 'export'` is also left unset in dev, only because Next.js will
not apply response headers otherwise. Dev also registers no service worker and has no page-view
counter: both exist only in production builds.

### Page-view counting

Production counts page views with Vercel Web Analytics, and nothing else.

- **A build-time flag.** `analyticsFlag` in `next.config.ts` sets `NEXT_PUBLIC_ANALYTICS` to
  `true` only when the build runs on Vercel for production (`VERCEL=1` and
  `VERCEL_ENV=production`). Everywhere else it is `false` and the counter is not in the bundle at
  all: local builds, `pnpm serve`, the e2e suite, preview deployments and other hosts never
  request `/_vercel/insights/`. Setting `NEXT_PUBLIC_ANALYTICS=true` or `false` overrides the
  detection. Web Analytics must also be enabled for the project in Vercel, or the script is a 404.
- **One integration.** `src/site/SiteAnalytics.tsx` is the only place the site touches analytics.
  The root layout imports it behind the flag; nothing else may render the vendor's component,
  load its script or call `window.va`.
- **What is sent.** `SiteAnalytics` renders the `@vercel/analytics/react` component with the route
  and path worked out from the path alone (the Next.js flavour of that component reads the query
  string, which is why it is not used). Every event passes through `redactEvent`
  (`src/lib/analytics.ts`), which cuts the address before any `?` or `#` and drops everything
  that is not a page view. Calculators keep what a person typed in the fragment, so this is the
  line that keeps it on the device. The privacy page lists exactly what is sent and must be
  changed together with that code.
- **The referrer.** The vendor script reads `document.referrer` itself and never shows it to the
  hook, so `narrowReferrer` replaces what the document answers with the bare site
  (`https://mail.example.org/`, no path, no query) when the `SiteAnalytics` module loads. The
  script sends it with the first page view of a page load and only when it names another site.
- **Order, and what happens if it fails.** Both redactions are in place before the script exists
  on the page: the referrer is narrowed at module load, and the hook is the first entry in the
  queue the script drains. If a document will not take the narrowed referrer, the script is never
  loaded; and the hook itself sends nothing unless the document answers with a bare site at that
  moment. `e2e/analytics.spec.ts` holds the script back to check the order and forces both
  failures.
- **Where it goes.** The script and the beacon are first-party: `/_vercel/insights/script.js` and
  `/_vercel/insights/view`. The content security policy is unchanged. The path is pinned rather
  than left to the randomised one Vercel can configure, so a person or a content blocker can
  recognise it.
- **Off switches.** A toggle in Settings (shown only in builds that count), and nothing is
  requested while the browser is offline.

### Error reports

Production also reports uncaught errors, so that crashes on the live site are seen. It is the
second and last thing that leaves the device, so its design is fixed and every line of it is held
by a test.

- **A build-time flag, like the counter's.** `errorReportsFlag` (`scripts/lib/error-reports.mjs`,
  read by `next.config.ts`) sets `NEXT_PUBLIC_ERROR_REPORTS` to `true` only for Vercel production
  builds (`VERCEL=1`, `VERCEL_ENV=production`) that have a valid `NEXT_PUBLIC_SENTRY_DSN`.
  `NEXT_PUBLIC_ERROR_REPORTS=true|false` overrides the detection but never turns reporting on
  without a DSN. Off, the build contains no reporting code: no listener, no chunk, no switch.
- **No weight on a normal page.** The listener is a few lines of the inline boot script
  (`site/error-reports-boot-script.ts`, rendered only on the server). It listens for `error` and
  `unhandledrejection` and holds the first five distinct errors that carry a stack. Only once one
  has happened does it `import()` the reporting chunk. That chunk is not part of the app's
  bundles: `scripts/build-reporter.mjs` (part of `pnpm gen`) bundles `site/error-reporter.ts` with
  Vite into `public/_reports/reporter.<hash>.js` and writes its address to
  `src/generated/error-reports.ts` for the boot script. A page on which nothing goes wrong fetches
  nothing extra, and `pnpm weight` sees no difference. A tool's error boundary, which keeps an
  error from reaching the window, hands it to the same listener (`reportCaughtError`).
- **The library as a bare client.** `@sentry/browser`'s `BrowserClient` with no integrations at
  all (so no breadcrumbs, sessions, tracing, replay or feedback), `maxBreadcrumbs: 0`, no client
  reports, and every `dataCollection` category off: no user, no inferred IP (`infer_ip: never`),
  no cookies, headers or query strings. Lint allows the library in that one file only.
- **What a report contains**, built from an allow-list by `scrubEvent` (`lib/error-reports.ts`,
  the `beforeSend`): the error's type; its message only when it matches a fixed list of browser
  error templates that cannot carry user-typed text or numbers, otherwise `[message withheld]` and
  the tag `message_withheld: true`, so the report says only what kind of error happened and where;
  its stack frames on the site's own origin, as bare script addresses with line and column; the
  page's bare address (`stripAddress`, as for page views); the tool id as the tag `tool`; the
  release (the build's git commit); and the event's time and random id. The message is first
  scrubbed (`scrubMessage`: quoted text, file names and paths, e-mail addresses, other sites'
  addresses, long numbers, long tokens and values engines copy unquoted become placeholders), then
  gated (`gateMessage`): it is sent only if the whole of it matches an entry of `ALLOWED_MESSAGES`,
  the fixed engine error templates V8, SpiderMonkey and JavaScriptCore really produce for ordinary
  failures that copy no run-time value (reading a property of undefined, not a function, not
  iterable, not defined, the recursion limit, a failed script load with its address cut off, an
  aborted or failed request, the fixed DOMException messages, WebAssembly traps, ResizeObserver's
  loop notice). Each entry is anchored at both ends and its only variable parts are an
  identifier-started code name of at most 80 characters (`[A-Za-z_$][A-Za-z0-9_$.[\]()]{0,79}` or
  `(intermediate value)` followed by a member/call continuation) or a fixed word or placeholder
  written out in the pattern — never bare digits or unquoted runtime values; a unit test reads
  every entry's source and fails otherwise. An entry with such a name does not count when a
  built-in function threw the error (its newest frame is the browser's own, `<anonymous>` or
  `[native code]`): there V8 prints the value the built-in was handed, unquoted, so
  `Object.groupBy(rows, "Name")` throws `Name is not a function`. For the same reason
  `<name> is not a constructor` is not on the list: V8's `Reflect.construct` prints there the
  value it was handed, and leaves no frame of its own to tell it by. Removing what could be typed can never be complete
  across three engines and their versions; deciding what may stay can. The library adds its own
  name and version. The browser and system come from the request's User-Agent header.
- **What is never reported.** A `ToolError` (an expected failure, whose message may name the
  person's file), anything without a stack, "Script error.", and any error with a frame that is
  not on the site's own origin (extensions, other sites, `blob:`), checked on the raw stack as
  well as the parsed one, because the library's parsers for Firefox and Safari turn a `blob:` frame
  into a plain address (`stackIsOwn`). At most five reports per page
  load, a repeat of the same error is dropped, and nothing is sent or kept while offline.
- **Where it goes.** The client posts to `/_reports/errors/` on the site's own origin (the
  library's `tunnel` option). `vercel.json` rewrites that path to the project's envelope endpoint,
  with the public key in the query string, so the content security policy stays
  `connect-src 'self'`. On Vercel the build fails if the rewrite and the DSN name different
  projects. The service worker never touches `/_reports/`. `scripts/serve.mjs` has no rewrites, so
  locally the path is a 404 and the tests answer it themselves.
- **Off switch.** "Send error reports" in Settings, beside the page-view switch, stored under its
  own key (`toolbox.error-reports`) so the settings every page reads do not grow. The boot script
  reads it each time an error happens: off, nothing is recorded and the chunk is never fetched.
  Automated browsers (`navigator.webdriver`) never report.
- **Readable stacks.** When `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set and
  reporting is on, `next.config.ts` turns on `productionBrowserSourceMaps` and
  `scripts/upload-sourcemaps.mjs`, between `next build` and the offline step, uploads each script
  and its map as files of the release (`~/_next/static/…`), then deletes the maps from `out/` so
  they are neither served nor listed for offline use. An upload failure is logged and does not
  fail the build. Without those variables there are no maps and the step does nothing.
- **The privacy page** says what a report contains, when one is sent, where it goes and how to
  turn it off, naming no vendor ("an error-reporting service"). `e2e/error-reports.spec.ts` holds
  each statement to a real report. Change them together.

## Self-hosted engines

`scripts/copy-vendor.mjs` copies wasm binaries, worker scripts and OCR data from `node_modules` into
`public/vendor/` before dev and build. `src/lib/vendor/urls.ts` is the only file that knows those
paths, and each engine has a helper that loads it from there:

| Engine    | Size on first use                                    | Notes                                                                                                                                                                                                      |
| --------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pdf.js    | about 1.3 MB plus fonts and character maps as needed | Worker, cMaps, standard fonts, image decoders.                                                                                                                                                             |
| Tesseract | about 7 MB                                           | Worker, three LSTM cores (the fastest the browser supports is chosen), English model.                                                                                                                      |
| qpdf      | about 1.4 MB                                         | `lib/vendor/qpdf.ts` starts the site's own worker (`qpdf.worker.ts`), which imports the Emscripten script from `/vendor/qpdf/`; one job per worker, ended afterwards. Encryption, decryption, permissions. |
| LAME      | about 130 KB                                         | MP3 encoding (LGPL, a separate file). `lib/vendor/mp3.ts` streams samples to its worker, which compiles `/vendor/mp3/mp3.wasm` and drives it through `mp3-engine.ts`; one job per worker.                  |
| libheif   | about 1.5 MB                                         | HEIF and HEIC decoding (LGPL, separate files). `lib/vendor/heif.ts`; its worker imports `/vendor/heif/libheif.js` as qpdf's does and runs `heif-decode.ts`; one job per worker.                            |

`public/vendor/` is about 20 MB and is not in git.

The same script places beside every engine its licence and source information: `LICENSE.txt`, a
generated `SOURCE.txt` naming the repository, the commit and the build files, and for the compiled
engines a
`third-party/` folder with the licence files of each library linked into them. That information
comes from `third-party/engines.json` and `third-party/texts/`, which are maintained by hand and
checked against the binaries by tests (see `third-party/README.md`).

**Integrity.** `vendor-manifest.json`, which is committed, lists every file under `public/vendor/`
with its size, its SHA-256 and the package and version it came from. The copy script recomputes all
of it from `node_modules` on every run and stops if anything differs, so an engine binary can only
change through a commit that also changes the manifest. A file is rewritten whenever its content
hash is wrong (not merely when its size or date differ), and anything in `public/vendor/` that is
not in the manifest is deleted. The manifest is also served, at `/vendor/manifest.json`. After a
deliberate upgrade, `pnpm vendor --update` rewrites it.

## Licences and third-party notices

One pipeline produces the licence gate, the credits page and the notice files, so they cannot
disagree. It runs in `pnpm gen`, which means before dev, build, lint, typecheck and test.

1. **Walk** (`scripts/licenses/tree.mjs`). Starting from `dependencies` in `package.json`, follow
   what is installed in `node_modules`: dependencies, installed optional dependencies and required
   peers. That closure is everything client code is able to import. Native binaries for one
   platform are set aside only when they are optional dependencies that `NATIVE_BINARIES` in
   `policy.mjs` names by name and licence; their own dependencies are still walked, and
   `pnpm licenses:check` names them.
2. **Gate** (`gate.mjs`, rules in `policy.mjs`). Each package's `license` field is parsed as an SPDX
   expression and must be satisfiable from the allow-list of permissive licences. Copyleft passes
   only for a component named, with its exact version, in `COPYLEFT_EXCEPTIONS`. The gate also
   checks that every exception has a matching source record, and that no licence file under
   `public/vendor/` contains a copyleft licence text outside a folder an exception covers. On
   failure it prints the package, the licence, which package requires it and what to do, and exits
   with status 1 before anything is written.
3. **Report** (`report.mjs`). For each package: its licence, a notice file made of its own
   `LICENSE`, `NOTICE`, third-party notice and similar files copied verbatim (and, when none of them
   is a licence file, the standard text of the licence it declares, and a sentence saying so). For
   each engine: its record from `third-party/engines.json`, with links to the files `copy-vendor`
   places. For the copies of other projects that `next` bundles into the pages (its own React, Node
   polyfills, legacy-browser polyfills): their record in `third-party/bundled.json`, which holds for
   one exact version of `next`.
4. **Write** (`scripts/generate-licenses.mjs`). `src/generated/licenses.ts` holds names, versions,
   licences and links for the page; `public/notices/` holds the texts, one file per package and all
   of them again in `THIRD-PARTY-NOTICES.txt`.

`pnpm licenses:check` runs steps 1 to 3 and writes nothing; it is the step named in `pnpm check`.

**Keeping the weight where it belongs.** About half a megabyte of licence text exists, and none of
it is in a script bundle or on any other page. The texts are static files that only `/licenses/`
links to and that are fetched only when someone opens one. The page itself is a server component
with no client code of its own, and it uses only utility classes other pages already use, so the
shared stylesheet does not change either. `globals.css` keeps `third-party/`, `vendor/` and
`vendor-manifest.json` out of Tailwind's source scan for the same reason: a word in a licence text
would otherwise become a class in every page's stylesheet. The only addition to other pages is the
footer link. The end-to-end suite asserts that no licence text reaches the page's HTML, another
page or a script bundle.

**What keeps the gate honest.** Three tests close the gaps a `license` field cannot see: code under
`src/` may import only packages from `dependencies`, and stylesheets only those or a devDependency
named in `SHIPPED_DEV_DEPENDENCIES` (so nothing reaches a bundle without passing the gate); nothing may import a package that ships under a copyleft exception, nor the package an LGPL library comes in (such a library may only be a separate file under `/vendor/`: LAME and libheif are, and `scripts/licenses/separate-files.mjs` fails the build if any of their code turns up in the export elsewhere); and every entry in
`pnpm-lock.yaml` must carry an integrity hash and come from the npm registry, except `xlsx`, which
is installed from the tarball committed in `vendor/` and checked against a pinned hash.

## Testing strategy

- **Unit (Vitest):** every tool's `logic.ts`; the shared library; `validateToolMeta` over every
  tool; the generator and scaffold scripts; a check that the site name appears only in
  `site.config.ts`; the plan (every tool and every `related` id is planned); the service worker,
  run unmodified in a sandbox with an in-memory cache and a scripted network; the page-weight and
  offline build steps against a miniature export; the redaction of analytics events; the shape of
  the CI workflow; the licence gate on made-up packages and on the real tree; the engine records
  against the installed binaries; `vendor-manifest.json` against `node_modules`.
- **Speed, without a stopwatch:** a new test does not compare one measurement with a fixed number
  of milliseconds, which fails on a slow or busy runner and passes slow code on a fast one. Older
  tests that still do (with a generous limit of a second or more) are moved over when next
  touched. To prove
  that work grows in step with its input, use `measureGrowth` from `@/lib/growth`: it times the
  code per run on an input and on sixteen times that input (processor time, fastest of several
  turns, the smaller input grown until one run is measurable, then both timed in batches) and
  passes when the larger takes under about 102 times as long: linear code takes about 16 (more
  when the larger input no longer fits the processor's cache; six times slower per item still
  passes) and quadratic code 256. `max`
  caps the larger input: keep it to sizes the code really meets, and large enough that the work
  outweighs the fixed cost of a call, or slow code could pass. Its own tests show it passes
  linear, n log n and cache-slowed linear code and fails quadratic code, even with a large linear
  part.
- **Smoke (Playwright, `e2e/smoke.spec.ts`):** every page and every tool route, in two projects
  (desktop light, phone dark). Fails on load errors, console errors, failed or off-site requests,
  sideways scrolling, or serious accessibility violations. New tools are included automatically.
- **Site (`e2e/site.spec.ts`):** security headers, the CSP actually blocking an outbound
  request, indexing defaults, metadata and JSON-LD, code splitting, on-demand search, the palette,
  favorites, recents, themes, 404.
- **Site chrome (`e2e/chrome.spec.ts`):** the palette, home search, saved lists, tool grids, header,
  icons and theme colour, in every browser project (Chromium, WebKit desktop and iPhone, Firefox):
  focus on open and close, typing during load, input methods, touch hints and targets, scroll lock.
- **Tools (`e2e/tools.spec.ts`):** real interactions with the exemplars, with genuine files built
  in memory and the downloads inspected; and input over a tool's limits being turned away, unread.
  This file and every `tool.e2e.ts` take `test` from `e2e/support.ts`, which watches the page for
  the whole test and fails a passing test on any console error, failed request or off-site request
  (under the CSP a blocked request shows only as a console error). A test that provokes an error on
  purpose says so with `watch.allow(pattern, reason)`. `scripts/scripts.test.mjs` fails on a tool
  test that imports `test` from `@playwright/test` instead.
- **Result bar (`e2e/result-bar.spec.ts`, `e2e/result-bar-2.spec.ts`):** the first in the text and
  file shells, the second in the generator, calculator, inspector and visual shells and the custom
  layouts that use the bar (figures, tables and CSV, Print, the keys that run and save, Save or
  share on an iPhone, 44 px controls on touch). In the first: a finished run lands
  on screen on a phone with one filled button and 44 px targets; Save, the Save menu and a renamed
  file from the keyboard; Share handing `File` objects with the outputs' names and types to a
  stood-in share sheet, with no request made and nothing added to the address; Share offered exactly
  where the browser says it can share the files.
- **Licences (`e2e/licenses.spec.ts`):** the page lists packages, engines, fonts and icons; every
  licence file it links to is served as text; the files under `/vendor/` match the manifest byte
  for byte; no licence text is in the page, in another page or in a script bundle.
- **The file launcher (`e2e/file-launcher.spec.ts`):** every entry point, the launcher's states and
  keyboard, hand-off in the same tab, a new tab and after a fresh load, 500 and 2,000 files with the
  frame gaps measured, accessibility, reduced motion, and the privacy rules. Runs in all five
  browser projects. Drops and pastes are events built in the page with real `File` objects.
- **Motion (`e2e/motion.spec.ts`):** the motion system in a real browser: a page opens still;
  controls give under the finger; the palette grows from its button and gives focus back the
  moment it closes; a followed link cross-fades the page with the header held still and a scrolled
  page is cut; rows, progress, the done mark, the drop zone and a calculator's changed figure;
  everything instant under either reduced-motion setting; and the larger surfaces keep their
  frames with the processor slowed four times. Runs in all five browser projects.
- **A tool's own (`src/tools/<category>/<slug>/tool.e2e.ts`):** optional, beside the tool, picked
  up by Playwright in every project that runs the tool tests, and watched like the tests above.
- **Other browsers (projects `webkit-desktop`, `webkit-iphone`, `firefox-desktop`;
  `pnpm e2e:browsers`):** the smoke suite over every page and tool route, the tool interaction
  tests, the result bar's tests (`e2e/result-bar.spec.ts`, `e2e/result-bar-2.spec.ts`) and every `tool.e2e.ts`, in the engine of Safari at desktop size and with an iPhone's
  screen and touch, and in Firefox. Where an engine lacks something (Safari cannot write WebP from
  a canvas; only Chromium lets a test read the clipboard), the test asserts what the tool says
  about it. Nothing is skipped, with one exception by design: the accessibility scan. It reads the
  DOM, which is the same in every engine, so the smoke test runs it on every static page and host
  tool in the two Chromium projects (desktop, and phone, where layout differs) and, in these three,
  only on a sample: the home page, a category page, settings and one tool of each shell
  (`CROSS_ENGINE_SCANS` in `scripts/lib/e2e-selection.mjs`), so that a problem only one engine's
  accessibility tree has still surfaces. Presets render their host's exact UI/DOM layout with
  different initial values, so `shouldScanAccessibility` skips the redundant axe scan on a preset
  when its host is in the same run (while still scanning a preset tested without its host, and
  running every non-axe smoke assertion on every preset). Everything else the smoke test checks runs
  on every page in every engine. `E2E_AXE_EVERY_ENGINE=1` scans every page and preset everywhere.
  Measured on 60 tool routes in the three engines (180 smoke tests, two workers, on the shared build
  machine at a load average of about 55): 6.5 minutes with the scan in every engine, twice; 3.5 and
  2.1 minutes without it. The scan was well over half the smoke test's time in those engines.
- **Offline (`e2e/offline.spec.ts`, project `offline`):** opens a tool, cuts the connection,
  reloads and uses it: a text tool, a tool whose library had not loaded yet, a worker tool, and
  pdf.js and Tesseract after one run online, and the files of qpdf, LAME and libheif saved by their first use. Also the shell pages, the offline page, the
  strip, headers from the cache, removing the copies, and a simulated deployment.
- **Offline, every route (`e2e/offline-all.spec.ts`, project `offline-all`):** the open, cut,
  reload check for every tool route. Not in the default suite: `pnpm e2e:offline`.
- **Error reports (`e2e/error-reports.spec.ts`):** against the default build, that no reporting
  code is in the output and an error sends nothing; against the flag-on build
  (`pnpm e2e:analytics`, in every browser engine), that an uncaught error on a tool page posts one
  report to `/_reports/errors/` holding only the allowed fields and none of the query, fragment,
  typed text or file name; that a page with no error fetches no reporting code and stays within
  its budget; that the Settings switch (by keyboard and by touch) stops everything; that
  `ToolError`s, foreign scripts and errors without a stack are never sent; the cap of five, one
  report per repeated error, nothing offline, nothing from an automated browser, a message that
  is on the list sent and one that is not withheld. The scrubbing and the gate are unit tested
  over hostile events (`src/lib/error-reports.test.ts`): every listed engine message is sent, every
  leak found so far is withheld, and no three characters in a row of 200 generated typed strings,
  set into every value-carrying engine message known, reach a report. The flag, DSN,
  rewrite and chunk in `scripts/error-reports.test.mjs`, the map upload in
  `scripts/upload-sourcemaps.test.mjs`.
- **Analytics (`e2e/analytics.spec.ts`):** against the default build, that no analytics code is
  in the output and nothing is injected; against a flag-on build (`pnpm e2e:analytics`), that
  the script is injected once, the redaction hook is queued before any page view, only bare
  paths and the bare site a visitor came from are reported, the Settings switch stops it, and
  nothing is loaded or sent when the referrer cannot be narrowed.

**The server the suite runs against.** Many checkouts share one machine. The suite serves this
checkout's `out/` on a port derived from the checkout's path (`scripts/lib/e2e-port.mjs`;
`E2E_PORT` overrides it), never reuses a server that is already listening there, and before any
test compares the server's `sw.js`, which differs in every build, with the one on disk
(`e2e/global-setup.ts`). A suite that would run against another checkout's build stops instead.

**One tool at a time.** `pnpm test:tool <id>` and `pnpm e2e:tool <id>` (`scripts/tool-check.mjs`)
run a tool's unit tests, those of the engines it imports and meta validation, and its page in all five browser projects plus the
offline check and its own `tool.e2e.ts`.

**What a change can affect (`pnpm e2e:affected`).** A batch that adds twenty tools does not need
the 600 it left alone re-tested in three engines. `scripts/e2e-affected.mjs` builds, reads
`git diff` against `--base` (default `origin/main`; committed, staged, unstaged and new files all
count, and a rename counts as its old and its new path) and decides with a pure function
(`selectAffected` in `scripts/lib/affected.mjs`, unit-tested over invented diffs in
`scripts/affected.test.mjs`):

| Changed                         | Affects                                                                                                                                                                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tools/<category>/<slug>/…` | that tool and every preset of it; for `meta.ts`, also every tool page whose build links to it (its card shows its copy)                                                                                           |
| a tool folder that is gone      | every tool of its category and every tool whose `meta.ts` names it (they may have shown its card)                                                                                                                 |
| `src/engines/<family>/…`        | every tool that imports the engine, directly or through other engines (the import reading `pnpm test:tool` uses), and their presets; full sweep if code outside `src/tools` imports it                            |
| `docs/`, top-level `*.md`       | nothing a page is built from                                                                                                                                                                                      |
| anything else                   | everything: `src/lib`, `src/ui`, `src/shells`, `src/site`, `src/app`, `src/strings`, `src/sw`, `src/content`, `scripts`, `e2e`, configuration, `package.json`, the lockfile, `vercel.json`, `public/`, `.github/` |

It prints its decision before running ("28 routes affected by 1 engine and 5 tool folders; full
sweep not needed", then each source). A narrowed run is one Playwright run over the seven projects
of the three full suites with `E2E_SELECTION` naming the selection file: the smoke test and the
reload-offline check visit only the selected routes (`toolsUnderTest` in `e2e/support.ts`) plus the
site's own pages, only their `tool.e2e.ts` files run, every Chromium spec runs as in
`pnpm e2e:only`, and WebKit and Firefox keep each cross-engine spec (`CROSS_ENGINE_SPECS` in
`scripts/lib/e2e-selection.mjs`: `chrome`, `tools`, `site-health`, `search`, `result-bar`,
`result-bar-2`, `dependencies`, `error-reports`, `file-launcher`, `home-hero`, `motion`) only when it names a selected tool. A selection that cannot be read, or
that names a route the build lacks, stops the run. When the change needs the full sweep the
command runs the three full suites and says why. When in doubt it chooses the full sweep: a false
"nothing affected" is the one answer it may never give, and a test feeds it every tracked file
outside the tool folders, engines and docs to prove each one selects everything. `--plan` prints
the decision without running anything, `--changed <path>` asks about a hypothetical change, and
`--no-build` reuses `out/`. Integrators run it for a tool-only batch; a batch that touches shared
code runs the full suites (the command does that by itself). Measured on the shared build machine
(two workers, load average 40 to 100) at 633 routes: `pnpm e2e:browsers` alone took 65 minutes
(3,324 tests); `pnpm e2e:affected` for a change to five tools and the `markdown` engine (28 routes)
took 8 minutes for all three suites together (721 tests: 455 in Chromium, 47 offline, 219 in
WebKit and Firefox).

**Full-sweep speedups.** When a change does require the full sweep (shared code, pushes to `main`,
or nightly runs), five optimisations keep the per-route cost low without weakening any check:

1. **Trace on CI retries only (`playwright.config.ts`).** `trace` is `process.env.CI ? 'on-first-retry' : 'off'` so passing tests never record and discard traces to disk, while CI retries still attach full traces on failure.
2. **Block service workers in `e2e/smoke.spec.ts`.** `test.use({ serviceWorkers: 'block' })` skips redundant SW registration and caching across 753 routes × 5 engines; service-worker behaviour is tested in `e2e/offline.spec.ts` and `e2e/offline-all.spec.ts`.
3. **Shorter network-quiet wait and no redundant offline `networkidle`.** `watchNetwork(page).quiet()` defaults to `150` ms (still verified by `the network wait` test in `e2e/smoke.spec.ts`), and `e2e/offline-all.spec.ts` drops `waitForLoadState('networkidle')` after the offline reload since `fromServiceWorker()`, `toolReady()`, `[data-offline-strip="offline"]`, `[data-offline-fact]` and `watch.assertClean()` already verify the offline render.
4. **Worker-scoped `BrowserContext` and `Page` reuse (`createReusablePageTest` in `e2e/support.ts`).** `e2e/smoke.spec.ts` and `e2e/offline-all.spec.ts` reuse one context and page per Playwright worker across per-route `test(...)` blocks (keeping sharding, retries and per-route reporting intact). `watchPage`, `watchScripts` and `watchNetwork` expose `dispose()` called in `finally` so no listeners or errors bleed across routes; between passing tests the fixture clears `localStorage` and `sessionStorage`, navigates to `about:blank`, and (in `offline-all`) restores online state and removes the site's service worker and everything stored for it (CDP `Storage.clearDataForOrigin`), so every route's first visit is answered by the network exactly as in a fresh context and an incomplete lazy-chunk list in a page's HTML still fails; any failure, timeout or closed page discards and recreates the context; and on `desktop-light` a persistent CDP `Network.setCacheDisabled({ cacheDisabled: true })` session keeps cold-load `expectWithinWeight` identical to a fresh context. Invariant tests in `e2e/smoke.spec.ts` and `e2e/offline-all.spec.ts` prove each property.
5. **Preset axe deduplication and memoised static server.** `shouldScanAccessibility` skips redundant axe scans on presets when their host is in the same run (strengthening `data-tool-host` to assert `tool.presetOf ?? tool.id`), and `scripts/serve.mjs` memoises `vercel.json` headers per pathname (`createHeaderResolver`), single-stats files and LRU-caches immutable `/_next/static/` assets in memory (up to 128 MiB, strictly bypassed whenever `rewrite` is passed).

Measured on a representative 60-tool sample across all 12 categories (including 12 presets with
their hosts, matching the catalogue's ~20% preset ratio, `--workers=4`, `E2E_PORT=6300`):

| Suite (60-tool sample + static pages)                 | Before (tests) | After (tests) | Change   |
| ----------------------------------------------------- | -------------- | ------------- | -------- |
| `e2e/smoke.spec.ts` (`desktop-light` + `phone-dark`)  | 48.7s (174)    | 35.9s (180)   | -26%     |
| `e2e/smoke.spec.ts` (WebKit desktop/iPhone + Firefox) | ~62.0s (261)   | 38.1s (270)   | -39%     |
| `e2e/offline-all.spec.ts` (`offline-all`)             | 21.0s (82)     | 13.6s (83)    | -35%     |
| **Combined sample total**                             | **~131.7s**    | **87.6s**     | **-33%** |

(After counts include 6 new reused-page invariant tests in Chromium smoke, 9 in WebKit/Firefox smoke, and 1 uncached-fallback invariant test in `offline-all`.)

Removing the service worker between `offline-all` routes was added after these figures; on another
60-tool sample it took that suite from 13.0 s to 14.8 s (83 and 85 tests, two runs each).

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on `main`:

| Job         | Does                                                                                 |
| ----------- | ------------------------------------------------------------------------------------ |
| `check`     | lint, typecheck, licence gate, unit tests; writes the plan status to the run summary |
| `build`     | `pnpm build`, `pnpm weight`, the selection; uploads `out/` (without engines) and it  |
| `e2e`       | `pnpm e2e:only` (Chromium), sharded                                                  |
| `offline`   | `pnpm e2e:offline`, sharded                                                          |
| `browsers`  | `pnpm e2e:browsers` (WebKit desktop and iPhone, Firefox), sharded                    |
| `analytics` | a second build with counting and error reports on, their specs, `pnpm weight` again  |
| `ci`        | passes only if all of the above passed: the one status check to require              |

The number of shards is computed from the number of tools by `scripts/ci-shards.mjs`, from the
pace measured on the runners (about 300 Chromium tests, 300 offline tests or 180 WebKit and Firefox
tests per job, each about nine minutes against a twenty-minute limit): six, two and thirteen at
484 tools; ten, three and twenty-three at 850. The
pnpm store, the Next.js build cache and the Playwright browsers are cached; every job has a
timeout; traces are uploaded when a browser job fails. Standard private-repository runners have
two cores, so Playwright runs two workers there.

**Pull requests test what they can affect.** After the build, the `build` job runs
`scripts/e2e-affected.mjs --plan` against the pull request's base (it checks out the whole history
for that) and writes `e2e-selection.json`, which the `e2e`, `offline` and `browsers` jobs download
and read through `E2E_SELECTION`; the decision is written to the run summary. A pull request that
touches only tool folders, engines and docs runs the narrowed suites; one that touches anything
shared runs everything. A push to `main`, a manual run and the nightly sweep always run everything
(the selection file then says `full`). For a narrowed run the shard counts come from the tests it
will really run, counted with `playwright test --list` (`scripts/ci-shards.mjs --selection`), at the
same tests per job, so a pull request of five tools and an engine starts about five jobs instead of
twenty-seven. The jobs, their commands and the `CI` check are the same either way.

**The nightly full sweep** (`.github/workflows/nightly.yml`) runs this whole workflow at 03:23 UTC,
so anything a narrowed run could miss is caught within a day. It costs runner time, so it is off
until the repository variable `NIGHTLY_FULL_SWEEP` is set to `true` (Settings, Secrets and
variables, Actions, Variables); a manual run from the Actions tab always runs.

## Deploying

`pnpm build` produces `out/`. On Vercel the project builds with `pnpm build` and `vercel.json`
supplies the headers. `vercel.json` also sets `"framework": null` and `"outputDirectory": "out"`, so
Vercel serves `out/` exactly as the tests do. With the Next.js preset it serves its own copy of
`next build`'s output instead, which lacks everything `scripts/build-offline.mjs` adds afterwards:
`/sw.js` is a 404 and pages carry no offline annotation. `"trailingSlash": true` keeps the 308
redirect from `/about` to `/about/` that the preset used to provide. On any other static host,
serve `out/` with directory indexes, `404.html` as the not-found page, the headers from
`vercel.json`, and `application/wasm` for `.wasm` files. `/sw.js` must not be cached without
revalidation (`vercel.json` sets `no-cache` on it).

After every production deploy, run `pnpm check:deploy https://<host>`. It fails unless `/sw.js`
answers 200 with a revalidating `Cache-Control`, and the home page and a tool page end with the
offline annotation. Every local suite serves `out/` and cannot see what the host does. For a
protected Vercel preview, set `VERCEL_AUTOMATION_BYPASS_SECRET` first.

Set at build time:

| Variable                       | Meaning                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`         | Canonical base URL, e.g. `https://example.org`. Used for canonical links, the sitemap and social cards. |
| `NEXT_PUBLIC_ALLOW_INDEXING`   | `true` to allow search engines. Anything else keeps the site unindexed.                                 |
| `NEXT_PUBLIC_ANALYTICS`        | Normally left unset: on for Vercel production builds, off elsewhere. `true` or `false` forces it.       |
| `NEXT_PUBLIC_SENTRY_DSN`       | The error-reporting project's DSN (public). Unset, error reports are off everywhere.                    |
| `NEXT_PUBLIC_ERROR_REPORTS`    | Normally left unset: on for Vercel production builds with a DSN. `true` or `false` forces it.           |
| `SENTRY_AUTH_TOKEN`            | Secret, production only. With the next two, source maps are uploaded and then removed from `out/`.      |
| `SENTRY_ORG`, `SENTRY_PROJECT` | The organisation and project slugs the maps are uploaded to.                                            |

## The plan

`planning/` holds the list of tools that are meant to exist (547 that match a reference tool, 309
of our own), cut into 37 slices. It is data for people and scripts and is excluded from the build,
lint and deployment. `pnpm plan:status` reports progress per slice, counting a preset as a built
route and saying how many of the built routes are presets; `pnpm plan:slice <id>` prints one slice
as a brief for its author. Tests fail when a tool folder or a `related` id is not in the plan, so
adding an unplanned tool is a deliberate edit to the plan. See `planning/README.md`.

`pnpm guard:tool-branch [--base main] [--allow <category>] [--engine <family>]
[--edit <category>/<slug>]` fails when a branch changes anything outside the tool folders, and the
engines, it is allowed to touch: new tool folders only, plus any existing tool named with `--edit`
(or `--tool`), the engines named with `--engine`, and no symbolic links. It compares with the later
of the points where the branch left `main` and `origin/main`, so a local `main` that a fetch did
not move does not count upstream commits as the branch's own. Authors run it before handing a
branch back and the merge step runs it again.
