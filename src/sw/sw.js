/*
 * The service worker: makes pages a person has opened work with no connection.
 *
 * This file is not bundled. scripts/build-offline.mjs copies it to out/sw.js
 * with one line prepended that defines `self.__OFFLINE_CONFIG` (the build id,
 * the pages to keep ready, and which files make up each engine). It is plain
 * JavaScript that runs as a classic service worker in every supporting browser.
 *
 * What it keeps, and when:
 *
 *   pages    The HTML of every page that was opened, plus a few that are saved
 *            at install so there is always somewhere to land (home, favorites,
 *            recent, and the "you are offline" page).
 *   static   The hashed files under /_next/static/ that those pages need:
 *            scripts, styles, fonts, and every chunk a tool can load later.
 *            The list comes from the page's own HTML; the build writes a
 *            tool's lazy chunks into a comment at the end of its page.
 *   vendor   Engine files under /vendor/ (pdf.js, qpdf, Tesseract, LAME, libheif), saved the
 *            first time a tool asks for them and never before.
 *   misc     Small root files: icons, the manifest, the search index.
 *
 * How it stays correct across deployments:
 *
 *   - HTML is always fetched from the network first. A saved copy is used
 *     only when the network fails (or takes longer than a few seconds), so a
 *     page never gets stuck on an old version.
 *   - Files under /_next/static/ are content-hashed and never change, so they
 *     are served from the cache. A saved page always finds exactly the files
 *     its own HTML names, which is what rules out old pages running new code.
 *   - A new deployment ships a new copy of this file. It takes over at once
 *     (it holds no build-specific logic that could clash with open tabs) and
 *     then drops hashed files that no saved page refers to any more.
 *
 * It never touches requests to other origins, anything that is not a GET,
 * /_vercel/ (page-view counting must reach the network or not happen),
 * /_reports/ (an error report and its chunk are sent now or not at all), or the
 * files that exist for search engines: robots.txt, the sitemap and the
 * IndexNow key. Those are the server's to answer, every time.
 */

/* global self, caches, fetch, Response, URL, clients */

const CONFIG = self.__OFFLINE_CONFIG;

const PREFIX = 'offline-';
const PAGES = `${PREFIX}pages-v1`;
const STATIC = `${PREFIX}static-v1`;
const MISC = `${PREFIX}misc-v1`;
const VENDOR = `${PREFIX}vendor-${CONFIG.vendor.version}`;
const CURRENT_CACHES = [PAGES, STATIC, MISC, VENDOR];

/** How long a navigation waits for the network before a saved copy is used. */
const NAVIGATION_TIMEOUT_MS = 4000;
/** A page fetched this recently is not fetched again when the page reports itself. */
const FRESH_MS = 60_000;
const STATIC_PREFIX = '/_next/static/';
const VENDOR_PREFIX = '/vendor/';
/**
 * How engine files are fetched before they are saved. Their addresses stay
 * the same across engine versions and the browser may cache them for a day,
 * so a plain fetch after an upgrade could hand back the old file, which would
 * then be kept under the new version for good (and mixed with new files of the
 * same engine). `no-cache` makes the browser check with the server first.
 */
const VENDOR_FETCH = 'no-cache';

/** path -> time its HTML last came from the network, for this worker's lifetime. */
const fetchedAt = new Map();
/** Engines whose required files have been checked since this worker started. */
const warmedEngines = new Set();

/* ----------------------------------------------------------------------- */
/* Small helpers                                                            */
/* ----------------------------------------------------------------------- */

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}

/** A response worth keeping: a real 200 from our own origin. */
function isStorable(response) {
  return response.status === 200 && response.type === 'basic' && !response.redirected;
}

/** Looks a path up in one cache, without creating the cache if it is not there. */
async function cached(cacheName, path) {
  return caches.match(path, { cacheName });
}

/**
 * A worker script reads its start-up parameters from the query or fragment of
 * its own address. A stored response carries the address it was stored under,
 * without them, and the browser would give the worker that address instead.
 * A copy with no address of its own makes the browser use the one requested.
 */
function forWorker(request, response) {
  if (request.destination !== 'worker' && request.destination !== 'sharedworker') return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/** Stores without ever failing the request it belongs to (quota, races). */
async function store(cacheName, path, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(path, response);
    return true;
  } catch {
    return false;
  }
}

/** Runs `task` over `items`, a few at a time. Rejects if any task rejects. */
async function inBatches(items, size, task) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length > 0) await task(queue.shift());
  });
  await Promise.all(workers);
}

/**
 * robots.txt, the sitemap, and the IndexNow key: a root .txt file named after
 * the 32-character key it holds (the same test scripts/indexnow.mjs applies).
 * What a search engine is told must be exactly what the server says now, so
 * these are never answered, saved or replaced by the offline page here.
 */
function isForSearchEngines(pathname) {
  return (
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    /^\/[0-9a-f]{32}\.txt$/i.test(pathname)
  );
}

function isPagePath(path) {
  return (
    typeof path === 'string' &&
    path.length < 512 &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.includes('?') &&
    !path.includes('#') &&
    !path.startsWith('/_next/') &&
    !path.startsWith(VENDOR_PREFIX) &&
    !path.startsWith('/_vercel/') &&
    !path.startsWith('/_reports/')
  );
}

/* ----------------------------------------------------------------------- */
/* What a page needs                                                        */
/* ----------------------------------------------------------------------- */

/**
 * Reads the list of files a page depends on out of its HTML.
 *
 * Every /_next/static/ address in the document counts: script and style tags,
 * font preloads, and the comment the build appends to tool pages, which lists
 * the chunks a tool loads only when it is used and the engines it relies on.
 * Legacy `nomodule` polyfills are left out; no browser with service workers
 * downloads them.
 */
function pageNeeds(html) {
  const legacy = new Set();
  for (const tag of html.match(/<script\b[^>]*\bnomodule\b[^>]*>/gi) || []) {
    const src = tag.match(/\bsrc="([^"]+)"/);
    if (src) legacy.add(src[1]);
  }
  const assets = new Set();
  for (const match of html.matchAll(/\/_next\/static\/[A-Za-z0-9_.~@$+=\/-]+/g)) {
    if (!legacy.has(match[0])) assets.add(match[0]);
  }
  let engines = [];
  const note = html.match(/<!--offline (\{.*?\})-->/);
  if (note) {
    try {
      engines = JSON.parse(note[1]).engines || [];
    } catch {
      engines = [];
    }
  }
  const title = html.match(/<title>([^<]*)<\/title>/);
  return { assets: [...assets], engines, title: title ? decodeEntities(title[1]) : '' };
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'");
}

/** Downloads whichever of `urls` are not saved yet. Rejects if one cannot be had. */
async function saveStatic(urls) {
  const cache = await caches.open(STATIC);
  const missing = [];
  for (const url of urls) {
    if (!(await cache.match(url))) missing.push(url);
  }
  await inBatches(missing, 6, async (url) => {
    const response = await fetch(url);
    if (!isStorable(response)) throw new Error(`could not save ${url} (${response.status})`);
    await cache.put(url, response);
  });
}

/**
 * Makes one page available offline: its HTML, its data for in-app navigation,
 * and every static file the HTML names. With `reuseFresh`, HTML that the
 * navigation handler stored moments ago is not downloaded a second time.
 */
async function savePage(path, { reuseFresh = false } = {}) {
  const pages = await caches.open(PAGES);
  let response;
  const recent = reuseFresh && Date.now() - (fetchedAt.get(path) || 0) < FRESH_MS;
  if (recent) response = await pages.match(path);

  if (!response) {
    try {
      // `no-cache` revalidates with the server, so this is the current page.
      const fresh = await fetch(path, { cache: 'no-cache' });
      if (!isStorable(fresh) || !isHtml(fresh)) throw new Error(`no page at ${path}`);
      await pages.put(path, fresh.clone());
      fetchedAt.set(path, Date.now());
      response = fresh;
    } catch (error) {
      // Offline, or the page is gone: fall back to the copy already held.
      response = await pages.match(path);
      if (!response) throw error;
    }
  }

  const needs = pageNeeds(await response.clone().text());
  await saveStatic(needs.assets);

  // The page's data, so moving between saved pages works without a reload.
  // Optional: without it the router falls back to loading the HTML.
  const dataPath = `${path}index.txt`;
  if (path.endsWith('/') && !(recent && (await pages.match(dataPath)))) {
    try {
      const data = await fetch(dataPath, { cache: 'no-cache' });
      if (isStorable(data)) await pages.put(dataPath, data);
    } catch {
      // Not fatal.
    }
  }
  return needs;
}

/* ----------------------------------------------------------------------- */
/* Engines                                                                  */
/* ----------------------------------------------------------------------- */

function engineOf(pathname) {
  const name = pathname.slice(VENDOR_PREFIX.length).split('/')[0];
  return CONFIG.vendor.engines[name] ? name : null;
}

/**
 * An engine works offline once every file it always needs is saved, plus one
 * complete variant where it has several (Tesseract picks a build to suit the
 * browser, and only the one actually used is ever downloaded).
 */
async function engineReady(name) {
  const rule = CONFIG.vendor.engines[name];
  if (!rule) return false;
  const cache = await caches.open(VENDOR);
  const has = async (file) => Boolean(await cache.match(file));
  for (const file of rule.required) if (!(await has(file))) return false;
  if (rule.oneOf.length === 0) return true;
  for (const group of rule.oneOf) {
    let complete = true;
    for (const file of group) {
      if (!(await has(file))) {
        complete = false;
        break;
      }
    }
    if (complete) return true;
  }
  return false;
}

/**
 * Once a tool has asked for any file of an engine, fetch the rest of the files
 * that engine always needs. For pdf.js that is its fonts and character maps:
 * which of them a document will want cannot be known until it is opened, and
 * by then there may be no connection.
 */
async function completeEngine(name) {
  if (warmedEngines.has(name)) return;
  warmedEngines.add(name);
  const rule = CONFIG.vendor.engines[name];
  const cache = await caches.open(VENDOR);
  const missing = [];
  for (const file of rule.required) if (!(await cache.match(file))) missing.push(file);
  try {
    await inBatches(missing, 4, async (file) => {
      const response = await fetch(file, { cache: VENDOR_FETCH });
      if (isStorable(response)) await cache.put(file, response);
    });
  } catch {
    // Try again the next time the engine is used.
    warmedEngines.delete(name);
  }
}

/* ----------------------------------------------------------------------- */
/* Status, for the page                                                     */
/* ----------------------------------------------------------------------- */

/** Whether a page is fully saved, and whether the engines it uses are too. */
async function pageStatus(path) {
  const page = await cached(PAGES, path);
  if (!page) return { path, saved: false, engines: {} };
  const needs = pageNeeds(await page.text());
  const cache = await caches.open(STATIC);
  let saved = true;
  for (const url of needs.assets) {
    if (!(await cache.match(url))) {
      saved = false;
      break;
    }
  }
  const engines = {};
  for (const name of needs.engines) engines[name] = await engineReady(name);
  return { path, saved, engines, title: needs.title };
}

/** Every saved page, for the offline page and Settings. */
async function savedPages() {
  const pages = await caches.open(PAGES);
  const list = [];
  for (const request of await pages.keys()) {
    const path = new URL(request.url).pathname;
    if (!path.endsWith('/') || path === CONFIG.offline) continue;
    const status = await pageStatus(path);
    if (status.saved) list.push({ path, title: status.title });
  }
  return list.sort((a, b) => a.path.localeCompare(b.path));
}

async function announce(message) {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) client.postMessage(message);
}

/** Sends a message to the one page that made a request, if it can be found. */
async function tell(clientId, message) {
  const client = clientId ? await clients.get(clientId) : undefined;
  if (client) client.postMessage(message);
}

/**
 * Deletes hashed files that no saved page refers to. Runs when a new version
 * of the worker takes over, which is when a deployment has replaced them.
 */
async function sweepStatic() {
  const pages = await caches.open(PAGES);
  const live = new Set();
  for (const request of await pages.keys()) {
    if (!new URL(request.url).pathname.endsWith('/')) continue;
    const response = await pages.match(request);
    if (!response) continue;
    for (const url of pageNeeds(await response.text()).assets) live.add(url);
  }
  const cache = await caches.open(STATIC);
  let removed = 0;
  for (const request of await cache.keys()) {
    if (!live.has(new URL(request.url).pathname)) {
      await cache.delete(request);
      removed += 1;
    }
  }
  return removed;
}

/* ----------------------------------------------------------------------- */
/* Lifecycle                                                                */
/* ----------------------------------------------------------------------- */

/**
 * Saves the pages there must always be somewhere to land on: the offline page
 * (required: without it there is nothing to fall back to), then the shell
 * pages and the small root files every page asks for.
 */
async function saveShell() {
  await savePage(CONFIG.offline);
  await Promise.allSettled(CONFIG.shell.map((path) => savePage(path)));
  const misc = await caches.open(MISC);
  await Promise.allSettled(
    CONFIG.misc.map(async (path) => {
      const response = await fetch(path, { cache: 'no-cache' });
      if (isStorable(response)) await misc.put(path, response);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(saveShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && !CURRENT_CACHES.includes(name)) await caches.delete(name);
      }
      await sweepStatic();
      await self.clients.claim();
    })(),
  );
});

/* ----------------------------------------------------------------------- */
/* Requests                                                                 */
/* ----------------------------------------------------------------------- */

function noop() {}

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

/** Pages: the network first, a saved copy if it fails or stalls, then the offline page. */
async function handleNavigation(event, url) {
  const path = url.pathname;
  const saved = await cached(PAGES, path);

  const fromNetwork = fetch(event.request).then((response) => {
    if (isStorable(response) && isHtml(response)) {
      fetchedAt.set(path, Date.now());
      event.waitUntil(store(PAGES, path, response.clone()));
    }
    return response;
  });
  // Keeps the worker alive until the network answers, even when a saved copy
  // has already been returned, so the fresh page still gets stored.
  event.waitUntil(fromNetwork.then(noop, noop));

  try {
    if (!saved) return await fromNetwork;
    // With a copy in hand, do not make the person wait out a dead connection.
    const first = await Promise.race([fromNetwork, timeout(NAVIGATION_TIMEOUT_MS)]);
    return first || saved;
  } catch (error) {
    if (saved) return saved;
    // The address without its trailing slash: send it to the saved page.
    if (!path.endsWith('/') && (await cached(PAGES, `${path}/`))) {
      return Response.redirect(`${path}/${url.search}`, 308);
    }
    const fallback = await cached(PAGES, CONFIG.offline);
    if (fallback) return fallback;
    throw error;
  }
}

/** Hashed files never change: the cache first, the network once. */
async function handleStatic(event, url) {
  const path = url.pathname;
  const hit = await cached(STATIC, path);
  if (hit) return forWorker(event.request, hit);
  const response = await fetch(event.request);
  if (isStorable(response)) {
    event.waitUntil(store(STATIC, path, response.clone()));
  } else if (response.status === 404 && /\.(js|css)$/.test(path)) {
    // The page asking is from a deployment that has been replaced. Only that
    // page is told: other tabs may well be on the current one.
    event.waitUntil(tell(event.clientId, { type: 'offline-stale' }));
  }
  return forWorker(event.request, response);
}

/** Engine files: the cache first; saved the first time a tool fetches them. */
async function handleVendor(event, url) {
  const path = url.pathname;
  const hit = await cached(VENDOR, path);
  if (hit) return hit;
  // Range requests never reach this handler, and engine files are plain
  // same-origin GETs, so the address alone is the whole request.
  const response = await fetch(url.href, { cache: VENDOR_FETCH });
  if (isStorable(response)) {
    const engine = engineOf(path);
    event.waitUntil(
      store(VENDOR, path, response.clone())
        .then(() => (engine ? completeEngine(engine) : undefined))
        // Whether a tool is fully available offline may just have changed.
        .then(() => announce({ type: 'offline-changed' })),
    );
  }
  return response;
}

/**
 * Page data for in-app navigation. Online it goes straight to the network.
 * Offline, a saved page answers from its saved data; for any other page the
 * router is told, quietly, to load the address as a document instead, which
 * brings it to `handleNavigation` and so to the offline page.
 */
async function handlePageData(event, url) {
  try {
    return await fetch(event.request);
  } catch (error) {
    if (url.pathname.endsWith('/index.txt')) {
      const saved = await cached(PAGES, url.pathname);
      if (saved) return saved;
      return new Response('', { status: 200, headers: { 'Content-Type': 'text/html' } });
    }
    throw error;
  }
}

/** Everything else on our origin: the network first, the last good copy offline. */
async function handleOther(event, url) {
  try {
    const response = await fetch(event.request);
    if (isStorable(response)) event.waitUntil(store(MISC, url.pathname, response.clone()));
    return response;
  } catch (error) {
    const saved = await cached(MISC, url.pathname);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_vercel/')) return;
  if (url.pathname.startsWith('/_reports/')) return;
  if (isForSearchEngines(url.pathname)) return;
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event, url));
  } else if (url.pathname.startsWith(STATIC_PREFIX)) {
    event.respondWith(handleStatic(event, url));
  } else if (url.pathname.startsWith(VENDOR_PREFIX)) {
    event.respondWith(handleVendor(event, url));
  } else if (url.pathname.endsWith('.txt') && url.searchParams.has('_rsc')) {
    event.respondWith(handlePageData(event, url));
  } else if (url.pathname === '/sw.js') {
    // Never answer for our own script.
  } else {
    event.respondWith(handleOther(event, url));
  }
});

/* ----------------------------------------------------------------------- */
/* Messages from pages                                                      */
/* ----------------------------------------------------------------------- */

const COMMANDS = {
  /** A page reports that it is open: save it and say how complete it is. */
  async visit(data) {
    if (!isPagePath(data.path)) return { saved: false, engines: {} };
    try {
      // After "forget", or if the browser evicted the cache, start over.
      if (!(await cached(PAGES, CONFIG.offline))) await saveShell();
      await savePage(data.path, { reuseFresh: true });
    } catch {
      // Report whatever is true now; an earlier visit may have saved it.
    }
    return pageStatus(data.path);
  },
  async status(data) {
    if (!isPagePath(data.path)) return { saved: false, engines: {} };
    return pageStatus(data.path);
  },
  async list() {
    return { pages: await savedPages() };
  },
  /** Removes every saved copy. The shell is saved again when a page is next opened. */
  async forget() {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX)) await caches.delete(name);
    }
    fetchedAt.clear();
    warmedEngines.clear();
    await announce({ type: 'offline-changed' });
    return { ok: true };
  },
};

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const command = COMMANDS[data.type];
  const port = event.ports && event.ports[0];
  if (!command) return;
  event.waitUntil(
    command(data).then(
      (result) => port && port.postMessage({ build: CONFIG.build, ...result }),
      () => port && port.postMessage({ build: CONFIG.build, error: true }),
    ),
  );
});
