/**
 * Reads facts out of the static export in out/: which scripts a page loads,
 * and which further chunks it can pull in on its own.
 *
 * Two build steps depend on this: the page-weight budget (what is downloaded
 * before anyone interacts) and the offline support (what must be saved so a
 * page keeps working without a connection). Both need to know about chunks
 * that appear in no HTML, because the bundler loads them at run time.
 *
 * How a tool's chunks are found:
 *
 *   1. The category host chunk holds a map from slug to a loader, written by
 *      the bundler as   "merge-pdf":()=>r.A(46831)
 *   2. The loader names the chunks to fetch before the tool module runs:
 *        46831,r=>{r.v(t=>Promise.all(["static/chunks/a.js",…].map(…)).then(…))}
 *      These are the tool's entry chunks: downloaded as soon as the page mounts.
 *   3. Any chunk may name more chunks in the same way (a library imported on
 *      first use, a web worker, the search panel). Following every
 *      "static/chunks/…" string from a page's scripts and a tool's entry
 *      chunks gives everything that page can ever ask for.
 *
 * On a tool page the host chunk also holds the loaders of every other tool in
 * the category. Those are left out when following references, or opening one
 * PDF tool would save all of them.
 *
 * Step 3 over-collects on purpose (a shared chunk may mention a library this
 * page never uses). For offline support, saving too much is safe and saving
 * too little is a broken page. Steps 1 and 2 are exact, and they throw when
 * the bundler's output stops matching, so a framework upgrade that changes
 * the format fails the build instead of silently shipping tools that cannot
 * work offline.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const STATIC_PREFIX = '/_next/';

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Gzip size at the highest level, the figure every budget here is stated in. */
export function gzipSize(buffer) {
  return gzipSync(buffer, { level: 9 }).length;
}

/**
 * The scripts and other static assets an HTML page declares.
 * `scripts` excludes `nomodule` polyfills, which no supported browser fetches.
 */
export function pageAssets(html) {
  const scripts = [];
  const legacyScripts = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)) {
    const src = match[1].split('?')[0];
    if (!src.startsWith(STATIC_PREFIX)) continue;
    (/\bnomodule\b/i.test(match[0]) ? legacyScripts : scripts).push(src);
  }
  const styles = [];
  const fonts = [];
  for (const match of html.matchAll(/<link\b[^>]*>/g)) {
    const href = match[0].match(/\bhref="([^"]+)"/)?.[1]?.split('?')[0];
    if (!href?.startsWith(STATIC_PREFIX)) continue;
    if (/\brel="stylesheet"/.test(match[0])) styles.push(href);
    else if (/\bas="font"/.test(match[0])) fonts.push(href);
  }
  const unique = (list) => [...new Set(list)];
  return {
    scripts: unique(scripts),
    legacyScripts: unique(legacyScripts),
    styles: unique(styles),
    fonts: unique(fonts),
  };
}

/** "static/chunks/x.js" or "/_next/static/chunks/x.js" strings inside a chunk, as URLs. */
export function chunkReferences(source) {
  const found = new Set();
  for (const match of source.matchAll(
    /["'`](?:\/_next\/)?(static\/(?:chunks|media)\/[A-Za-z0-9_.~@$+=-]+)["'`]/g,
  )) {
    found.add(`${STATIC_PREFIX}${match[1]}`);
  }
  return [...found];
}

/**
 * `slug: () => r.A(id)` entries of a host chunk's loader map. The minifier
 * writes a numeric id in whichever form is shortest (801000 as 801e3, in
 * principle a large one in hex), and not always in the same form as the
 * loader's definition, which may keep the plain digits.
 */
const MAP_ENTRY =
  /(?:"([a-z0-9-]+)"|(?<=[{,])([a-z0-9]+)):\(\)=>[\w$]+\.A\((0[xX][\da-fA-F]+|\d+(?:[eE]\d+)?|"[^"]+")\)/g;

/** Every way the minifier may spell this module id. */
function idSpellings(moduleId) {
  if (moduleId.startsWith('"')) return [escapeRegExp(moduleId)];
  const value = Number(moduleId);
  if (!Number.isSafeInteger(value)) return [escapeRegExp(moduleId)];
  const digits = String(value);
  const spellings = [
    digits,
    `0[xX]0*${value.toString(16).replace(/[a-f]/g, (c) => `[${c}${c.toUpperCase()}]`)}`,
  ];
  const zeros = /0*$/.exec(digits)[0].length;
  for (let k = 1; k <= zeros && k < digits.length; k += 1) {
    spellings.push(`${digits.slice(0, -k)}[eE]${k}`);
  }
  return spellings;
}

/** The definition of the loader with this module id, capturing its body. */
function loaderDefinition(moduleId) {
  return new RegExp(
    `(?:^|(?<=[,\\[(]))(?:${idSpellings(moduleId).join('|')}),[\\w$]+=>\\{[\\w$]+\\.v\\(([^{}]*)\\)\\}`,
    'g',
  );
}

const FORMAT_HINT =
  "The bundler's output format may have changed: see scripts/lib/build-output.mjs.";

export function createBuildReader(outDir) {
  const sources = new Map();
  const sizes = new Map();
  const references = new Map();

  function filePath(url) {
    return path.join(outDir, decodeURIComponent(url.split('?')[0]));
  }

  function read(url) {
    let source = sources.get(url);
    if (source === undefined) {
      const file = filePath(url);
      if (!existsSync(file)) throw new Error(`build output is missing ${url}`);
      source = readFileSync(file, 'utf8');
      sources.set(url, source);
    }
    return source;
  }

  /** Gzip bytes of one asset. */
  function size(url) {
    let bytes = sizes.get(url);
    if (bytes === undefined) {
      bytes = gzipSize(readFileSync(filePath(url)));
      sizes.set(url, bytes);
    }
    return bytes;
  }

  function html(route) {
    const file = path.join(outDir, route, 'index.html');
    if (!existsSync(file)) throw new Error(`build output has no page for ${route || '/'}`);
    return readFileSync(file, 'utf8');
  }

  /**
   * Every chunk reachable from `start` by following chunk references.
   * `rewrite(url, source)` may return a different source to scan for a chunk.
   */
  function reachable(start, rewrite) {
    const seen = new Set(start);
    const queue = [...start];
    while (queue.length > 0) {
      const url = queue.pop();
      if (!url.endsWith('.js')) continue;
      const rewritten = rewrite?.(url, read(url));
      const next = rewritten === undefined ? referencesOf(url) : existing(rewritten);
      for (const reference of next) {
        if (seen.has(reference)) continue;
        seen.add(reference);
        queue.push(reference);
      }
    }
    return [...seen];
  }

  /** The emitted chunks a source names. A name with no file behind it is dropped. */
  function existing(source) {
    return chunkReferences(source).filter((reference) => existsSync(filePath(reference)));
  }

  /**
   * What one chunk refers to. Scanned once: shared chunks are reached from
   * every page, and there are hundreds of pages.
   */
  function referencesOf(url) {
    let found = references.get(url);
    if (!found) {
      found = existing(read(url));
      references.set(url, found);
    }
    return found;
  }

  /**
   * A page that is not a tool: what its HTML loads, and what those scripts
   * may load later (the search panel, the command palette, the search code).
   */
  function staticPage(route) {
    const assets = pageAssets(html(route));
    const known = new Set(assets.scripts);
    return {
      ...assets,
      entry: [],
      lazy: reachable(assets.scripts).filter((url) => !known.has(url)),
    };
  }

  /**
   * Everything known about one tool page.
   *   scripts  in the HTML, loaded with the page
   *   entry    loaded on mount, with no interaction
   *   lazy     may be loaded later (libraries on first use, workers)
   */
  function toolPage(category, slug) {
    const assets = pageAssets(html(`${category}/${slug}`));
    const { scripts } = assets;

    // 1. The host chunk and this tool's loader id.
    let host;
    let moduleId;
    const siblings = [];
    for (const url of scripts) {
      const entries = [...read(url).matchAll(MAP_ENTRY)];
      const own = entries.find((entry) => (entry[1] ?? entry[2]) === slug);
      if (!own) continue;
      host = url;
      moduleId = own[3];
      for (const entry of entries) siblings.push(entry[3]);
      break;
    }
    if (!host) {
      throw new Error(
        `could not find the loader for "${slug}" in its page scripts. ${FORMAT_HINT}`,
      );
    }

    // 2. The chunks that loader fetches.
    let entry;
    for (const url of scripts) {
      const match = loaderDefinition(moduleId).exec(read(url));
      if (match) {
        entry = chunkReferences(match[1]).filter((chunk) => !scripts.includes(chunk));
        break;
      }
    }
    if (!entry) {
      throw new Error(`found the loader id for "${slug}" but not its chunk list. ${FORMAT_HINT}`);
    }

    // 3. Everything reachable, with the other tools' loaders hidden.
    const withoutSiblings = (url, source) => {
      if (url !== host) return undefined;
      let masked = source;
      for (const id of siblings) masked = masked.replace(loaderDefinition(id), '');
      return masked;
    };
    const known = new Set([...scripts, ...entry]);
    const lazy = reachable([...scripts, ...entry], withoutSiblings).filter(
      (url) => !known.has(url),
    );
    return { ...assets, entry, lazy };
  }

  return { read, size, html, toolPage, staticPage, reachable, filePath };
}

/** Tool ids in the build, from the search index the site itself serves. */
export function builtTools(outDir) {
  const index = JSON.parse(readFileSync(path.join(outDir, 'search-index.json'), 'utf8'));
  return index.tools.map(([id]) => id);
}

/**
 * The pages directly under out/ that are not tools: the home page, category
 * pages and the handful of others. `dir` is the folder holding index.html.
 */
export function builtStaticPages(outDir, categories) {
  const dirs = [''];
  for (const entry of readdirSync(outDir, { withFileTypes: true })) {
    // 404 is the not-found page: it is served with an error status, never saved.
    if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name === 'vendor') continue;
    if (entry.name === '404') continue;
    if (existsSync(path.join(outDir, entry.name, 'index.html'))) dirs.push(entry.name);
  }
  return dirs.map((dir) => ({
    route: `/${dir ? `${dir}/` : ''}`,
    kind: dir === '' ? 'home' : categories.includes(dir) ? 'category' : 'page',
    dir,
  }));
}
