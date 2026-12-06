# Open Jellykit

**Open Jellykit** is the open-source codebase behind [Open Jellykit](https://www.openjellykit.com): a static website of 800+ small browser tools for PDFs, images, audio, video, code, data, text, design, calculators, security, business, social, and files.

Every tool runs 100% on your device in the browser—no uploads, no accounts, and no server runtime.

## Highlights

- **Privacy by construction:** A strict Content Security Policy (`connect-src 'self' blob: data:`) and ESLint rules prevent tool and engine code from calling network APIs.
- **Works offline:** A service worker caches each page you visit along with its JavaScript chunks and self-hosted WebAssembly engines (`pdf.js`, `Tesseract.js`, `qpdf`, `libheif`, `LAME`).
- **Fast static export:** Built with Next.js (`output: 'export'`), strict per-route JavaScript weight budgets (`page-weight.config.json`), and zero-JS static tool chrome.
- **Automated licence compliance:** Every shipped dependency is verified by `pnpm licenses:check` and published on `/licenses/`. LGPL WebAssembly codecs (`LAME`, `libheif-js`) are served strictly as unmodified separate files under `/vendor/`, never bundled into application chunks.

## Getting started

Requires Node 24 and pnpm 11.

```bash
pnpm install
pnpm e2e:install   # once: Chromium, WebKit and Firefox for end-to-end tests
pnpm dev           # http://localhost:3000
```

### Common commands

```bash
pnpm check         # lint, typecheck, licence gate, unit tests, production build, page weight
pnpm e2e           # build, then Chromium end-to-end tests against out/
pnpm e2e:browsers  # WebKit (desktop, iPhone) and Firefox suites against out/
pnpm e2e:offline   # verify every tool route reloads offline
pnpm e2e:affected  # build, then run only browser tests affected by your diff
pnpm serve         # serve out/ on http://localhost:4173 with production headers
pnpm weight        # check JavaScript weight budgets in out/
pnpm site-health   # validate headings, meta ranges, canonicals, and JSON-LD in out/
```

## Adding a tool

A tool lives entirely in `src/tools/<category>/<slug>/` and requires no edits to shared files:

```bash
pnpm new:tool <category> <slug> --shell <text|file|generator|calculator|inspector|visual>
pnpm new:tool <category> <slug> --preset-of <category>/<slug>
pnpm test:tool <category>/<slug>
pnpm e2e:tool <category>/<slug>
pnpm guard:tool-branch --allow <category>
```

See [docs/ADDING_A_TOOL.md](docs/ADDING_A_TOOL.md) and [CONTRIBUTING.md](CONTRIBUTING.md) for the full contract.

## Self-hosting & configuration

Product branding, tagline, and links live in a single file: [`src/site.config.ts`](src/site.config.ts). Forks using a different brand name should set `namesake: undefined` (which also suppresses `independenceNote`) and update `name`, `teamName`, `domainName`, `alternateNames`, `tagline`, `description`, `repoUrl`, and `sameAs` (keep `name` distinctive and reasonably short so document titles stay within the 30–65 character SEO range enforced in `src/lib/page-copy.ts`).

Copy `.env.example` to `.env.local` (values are read at build time):

| Variable                     | Default                 | Meaning                                                                                                                 |
| ---------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`       | `http://localhost:3000` | Canonical base URL of your deployment (**must be set** for any live deployment; drives canonicals, sitemap, and email). |
| `NEXT_PUBLIC_ALLOW_INDEXING` | `false`                 | Kept `false` by default (`noindex` + `Disallow: /`). Set to `true` for production.                                      |

### Deploying

`pnpm build` writes a complete static site to `out/`.

- **Vercel:** `vercel.json` configures the build command, serves `out/` directly (`"framework": null`), and attaches the security headers (`CSP`, `COOP`, `CORP`, `HSTS`, `Permissions-Policy`, `/sw.js` `no-cache`).
- **Other static hosts:** Serve `out/` with directory indexes, `404.html`, `application/wasm` for `.wasm`, and the headers from `vercel.json`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#deploying).
- **Verify a live deploy:** Run `pnpm check:deploy https://<your-host>` to confirm `/sw.js` revalidation headers and offline annotations.

### Optional production telemetry

Local builds and non-Vercel deploys compile with **zero** analytics and **zero** error reporting.

- **Page-view counting:** Enabled automatically only on Vercel production builds (`VERCEL=1`, `VERCEL_ENV=production`) via Vercel Web Analytics, with query strings/fragments stripped and `document.referrer` narrowed to bare origin. Override with `NEXT_PUBLIC_ANALYTICS=true|false`.
- **Error reports:** Off unless `NEXT_PUBLIC_SENTRY_DSN` is set (and `VERCEL_ENV=production` or `NEXT_PUBLIC_ERROR_REPORTS=true`). Because `connect-src` stays `'self'`, self-hosted Vercel deployments that enable Sentry must add a rewrite in `vercel.json` forwarding `/_reports/errors/` to their own Sentry envelope URL (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#error-reports)).
- **IndexNow (optional):** To submit URLs with `pnpm indexnow -- --site <url>`, place your own 32-hex-character `<key>.txt` file (containing `<key>`) in `public/`.

## Documentation

- [docs/ADDING_A_TOOL.md](docs/ADDING_A_TOOL.md): contract for tool authors
- [docs/SHELLS.md](docs/SHELLS.md): shells, UI kit, and design tokens
- [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md): installed libraries and licence policy
- [third-party/README.md](third-party/README.md): source and licence records for vendored engines
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): system design, offline caching, budgets, and CI

## Licence

Open Jellykit's source code is licensed under the [MIT License](LICENSE).

Third-party bundled libraries and self-hosted WebAssembly engines retain their own licences, listed in `/licenses/` and [third-party/README.md](third-party/README.md). In particular, the `LAME` (LGPL-2.0-or-later, conveyed under LGPL-3.0) and `libheif-js` (LGPL-3.0) codecs are loaded at runtime as separate, unmodified files under `/vendor/`, and `Liberation Sans` 1.07.4 is distributed under GPL-2.0 with the font exception.
