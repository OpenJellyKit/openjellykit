import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderServiceWorker } from './build-offline.mjs';

/*
 * Runs the real service worker source (src/sw/sw.js, with a configuration in
 * front exactly as the build writes it) inside a sandbox with an in-memory
 * Cache Storage and a scripted network. Nothing here is a reimplementation:
 * the handlers under test are the ones that ship.
 */

const ORIGIN = 'https://site.test';
const TEMPLATE = readFileSync(new URL('../src/sw/sw.js', import.meta.url), 'utf8');

/** Representative 32-hex IndexNow ownership key path. */
const INDEXNOW_KEY_FILES = ['/0123456789abcdef0123456789abcdef.txt'];

const CONFIG = {
  build: 'build-1',
  offline: '/offline/',
  shell: ['/'],
  misc: ['/icon.svg'],
  vendor: {
    version: 'v1',
    engines: {
      pdfjs: { required: ['/vendor/pdfjs/worker.mjs', '/vendor/pdfjs/font.pfb'], oneOf: [] },
      tesseract: {
        required: ['/vendor/tesseract/worker.js'],
        oneOf: [
          ['/vendor/tesseract/core/simd.js', '/vendor/tesseract/core/simd.wasm'],
          ['/vendor/tesseract/core/plain.js'],
        ],
      },
    },
  },
};

/** A same-origin 200, which is what `fetch` hands a service worker. */
class SiteResponse extends Response {
  get type() {
    return 'basic';
  }
  clone() {
    return Object.setPrototypeOf(super.clone(), SiteResponse.prototype);
  }
  static redirect(location, status) {
    return Response.redirect(new URL(location, ORIGIN), status);
  }
}

function html(body, extra = '') {
  return `<!doctype html><html><head><title>${body} · Site</title>
<link rel="stylesheet" href="/_next/static/chunks/app.css"/>
<link rel="preload" href="/_next/static/media/font.woff2" as="font"/></head>
<body>${body}<script src="/_next/static/chunks/main.js" async=""></script>
<script src="/_next/static/chunks/polyfills.js" noModule=""></script>
<script>self.__next_f.push([1,"\\"/_next/static/chunks/page.js\\""])</script></body></html>${extra}`;
}

const TOOL_NOTE =
  '\n<!--offline {"assets":["/_next/static/chunks/tool.js","/_next/static/chunks/lib-lazy.js"],"engines":["pdfjs"]}-->';

function createWorld() {
  const stores = new Map();
  const pathOf = (key) => new URL(typeof key === 'string' ? key : key.url, ORIGIN).pathname;

  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async match(key) {
          const hit = entries.get(pathOf(key));
          return hit ? hit.clone() : undefined;
        },
        async put(key, response) {
          entries.set(pathOf(key), response);
        },
        async keys() {
          return [...entries.keys()].map((path) => ({ url: `${ORIGIN}${path}` }));
        },
        async delete(key) {
          return entries.delete(pathOf(key));
        },
      };
    },
    async match(key, { cacheName }) {
      const hit = stores.get(cacheName)?.get(pathOf(key));
      return hit ? hit.clone() : undefined;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };

  /** path -> body. Anything else is a 404. `online = false` makes fetch reject. */
  const site = new Map([
    ['/', html('Home')],
    ['/offline/', html('Offline')],
    ['/pdf/tool/', html('Tool', TOOL_NOTE)],
    ['/about/', html('About')],
    ['/index.txt', 'rsc home'],
    ['/offline/index.txt', 'rsc offline'],
    ['/pdf/tool/index.txt', 'rsc tool'],
    ['/icon.svg', '<svg/>'],
    ['/search-index.json', '{}'],
  ]);
  for (const name of ['app.css', 'main.js', 'page.js', 'tool.js', 'lib-lazy.js', 'polyfills.js']) {
    site.set(`/_next/static/chunks/${name}`, `/* ${name} */`);
  }
  site.set('/_next/static/media/font.woff2', 'font');
  for (const file of [
    '/vendor/pdfjs/worker.mjs',
    '/vendor/pdfjs/font.pfb',
    '/vendor/tesseract/worker.js',
    '/vendor/tesseract/core/simd.js',
    '/vendor/tesseract/core/simd.wasm',
    '/vendor/tesseract/core/plain.js',
  ]) {
    site.set(file, file);
  }

  const world = {
    stores,
    site,
    online: true,
    stalled: false,
    requests: [],
    /** path -> the cache mode of each fetch for it, in order. */
    cacheModes: new Map(),
    messages: [],
    skipped: 0,
    claimed: 0,
  };

  const fetch = async (input, init = {}) => {
    const path = pathOf(input);
    world.requests.push(path);
    const mode = init.cache ?? (typeof input === 'string' ? undefined : input.cache) ?? 'default';
    world.cacheModes.set(path, [...(world.cacheModes.get(path) ?? []), mode]);
    if (world.stalled) return new Promise(() => undefined);
    if (!world.online) throw new TypeError('Failed to fetch');
    if (!site.has(path)) return new SiteResponse('not found', { status: 404 });
    const type = path.endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream';
    return new SiteResponse(site.get(path), { status: 200, headers: { 'Content-Type': type } });
  };

  const handlers = {};
  const self = {
    __OFFLINE_CONFIG: undefined,
    location: { origin: ORIGIN },
    addEventListener: (type, handler) => (handlers[type] = handler),
    skipWaiting: async () => (world.skipped += 1),
    clients: { claim: async () => (world.claimed += 1) },
  };
  const clients = {
    matchAll: async () => [{ postMessage: (message) => world.messages.push(message) }],
    get: async (id) => ({ postMessage: (message) => world.messages.push({ ...message, to: id }) }),
  };

  world.start = (config = CONFIG) => {
    const context = vm.createContext({
      self,
      caches,
      clients,
      fetch,
      Response: SiteResponse,
      URL,
      // Looked up at call time, so fake timers installed later still apply.
      setTimeout: (...args) => globalThis.setTimeout(...args),
      Date,
      Promise,
      JSON,
      Map,
      Set,
      Array,
      Boolean,
      Error,
    });
    vm.runInContext(renderServiceWorker(TEMPLATE, config), context);
  };

  /** Fires a lifecycle event and waits for everything it asked to be kept alive for. */
  world.dispatch = async (type, init = {}) => {
    const pending = [];
    const event = { ...init, waitUntil: (promise) => pending.push(promise) };
    handlers[type](event);
    while (pending.length > 0) await pending.shift();
    return event;
  };

  /** Fires a fetch event. Returns what was passed to respondWith, and the keep-alive work. */
  world.fetchEvent = (
    path,
    { mode = 'no-cors', method = 'GET', headers = {}, destination = '', clientId = '' } = {},
  ) => {
    const pending = [];
    let answer = null;
    handlers.fetch({
      clientId,
      request: {
        url: new URL(path, ORIGIN).href,
        method,
        mode,
        destination,
        headers: new Headers(headers),
      },
      respondWith: (promise) => (answer = Promise.resolve(promise)),
      waitUntil: (promise) => pending.push(promise),
    });
    return { answer, pending };
  };

  /** Fires a fetch event. Resolves to the response, or null if it was not handled. */
  world.request = async (path, options) => {
    const { answer, pending } = world.fetchEvent(path, options);
    if (!answer) return null;
    const response = await answer;
    while (pending.length > 0) await pending.shift();
    return response;
  };

  world.send = async (data) => {
    let reply;
    await world.dispatch('message', {
      data,
      ports: [{ postMessage: (message) => (reply = message) }],
    });
    return reply;
  };

  world.keys = (name) => [...(stores.get(name)?.keys() ?? [])].sort();
  return world;
}

async function installed() {
  const world = createWorld();
  world.start();
  await world.dispatch('install');
  await world.dispatch('activate');
  return world;
}

const PAGES = 'offline-pages-v1';
const STATIC = 'offline-static-v1';
const VENDOR = 'offline-vendor-v1';
const MISC = 'offline-misc-v1';

afterEach(() => {
  vi.useRealTimers();
});

describe('install and activate', () => {
  it('saves the offline page, the shell and the small root files, then takes over', async () => {
    const world = await installed();
    expect(world.keys(PAGES)).toEqual(['/', '/index.txt', '/offline/', '/offline/index.txt']);
    expect(world.keys(STATIC)).toEqual([
      '/_next/static/chunks/app.css',
      '/_next/static/chunks/main.js',
      '/_next/static/chunks/page.js',
      '/_next/static/media/font.woff2',
    ]);
    expect(world.keys(MISC)).toEqual(['/icon.svg']);
    expect(world.skipped).toBe(1);
    expect(world.claimed).toBe(1);
  });

  it('never downloads an engine or a legacy polyfill ahead of time', async () => {
    const world = await installed();
    expect(world.requests.some((path) => path.startsWith('/vendor/'))).toBe(false);
    expect(world.requests).not.toContain('/_next/static/chunks/polyfills.js');
    expect(world.keys(VENDOR)).toEqual([]);
  });

  it('fails to install when the offline page cannot be saved', async () => {
    const world = createWorld();
    world.site.delete('/offline/');
    world.start();
    await expect(world.dispatch('install')).rejects.toThrow();
    expect(world.skipped).toBe(0);
  });

  it('still installs when a shell page is missing', async () => {
    const world = createWorld();
    world.site.delete('/');
    world.start();
    await world.dispatch('install');
    expect(world.keys(PAGES)).toEqual(['/offline/', '/offline/index.txt']);
    expect(world.skipped).toBe(1);
  });

  it('drops caches from older versions and hashed files no saved page names', async () => {
    const world = await installed();
    const old = await world.stores.get(STATIC);
    old.set('/_next/static/chunks/from-an-old-build.js', new SiteResponse('old'));
    world.stores.set('offline-vendor-v0', new Map([['/vendor/pdfjs/worker.mjs', 'x']]));
    world.stores.set('offline-pages-v0', new Map());
    world.stores.set('someone-elses-cache', new Map());

    await world.dispatch('activate');
    expect(world.keys(STATIC)).not.toContain('/_next/static/chunks/from-an-old-build.js');
    expect(world.keys(STATIC)).toContain('/_next/static/chunks/main.js');
    const names = [...world.stores.keys()];
    expect(names).not.toContain('offline-vendor-v0');
    expect(names).not.toContain('offline-pages-v0');
    expect(names).toEqual(expect.arrayContaining([MISC, PAGES, STATIC, 'someone-elses-cache']));
  });
});

describe('pages', () => {
  it('come from the network when there is one, and the copy is refreshed', async () => {
    const world = await installed();
    world.site.set('/', html('Home, updated'));
    const response = await world.request('/', { mode: 'navigate' });
    expect(await response.text()).toContain('Home, updated');
    expect(await (await world.stores.get(PAGES).get('/')).text()).toContain('Home, updated');
  });

  it('come from the saved copy when the network fails', async () => {
    const world = await installed();
    world.online = false;
    const response = await world.request('/?utm_source=x', { mode: 'navigate' });
    expect(await response.text()).toContain('Home');
  });

  it('fall back to the offline page when nothing is saved for the address', async () => {
    const world = await installed();
    world.online = false;
    const response = await world.request('/about/', { mode: 'navigate' });
    expect(await response.text()).toContain('Offline');
    expect(response.status).toBe(200);
  });

  it('redirect an address without its trailing slash to the saved page', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    world.online = false;
    const response = await world.request('/pdf/tool?x=1', { mode: 'navigate' });
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`${ORIGIN}/pdf/tool/?x=1`);
  });

  it('use the saved copy when the network stalls, without waiting for it', async () => {
    const world = await installed();
    vi.useFakeTimers();
    world.stalled = true;
    let response;
    void world.fetchEvent('/', { mode: 'navigate' }).answer.then((value) => (response = value));
    await vi.advanceTimersByTimeAsync(3900);
    expect(response).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    // The saved copy was returned although the network never answered.
    expect(await response.text()).toContain('Home');
  });

  it('are not saved when the server answers with an error', async () => {
    const world = await installed();
    const response = await world.request('/missing/', { mode: 'navigate' });
    expect(response.status).toBe(404);
    expect(world.keys(PAGES)).not.toContain('/missing/');
  });
});

describe('a visited page', () => {
  it('is saved with everything its HTML names, including the lazy chunks in its note', async () => {
    const world = await installed();
    const status = await world.send({ type: 'visit', path: '/pdf/tool/' });
    expect(status).toMatchObject({ build: 'build-1', saved: true, engines: { pdfjs: false } });
    expect(world.keys(PAGES)).toContain('/pdf/tool/');
    expect(world.keys(PAGES)).toContain('/pdf/tool/index.txt');
    expect(world.keys(STATIC)).toEqual(
      expect.arrayContaining(['/_next/static/chunks/tool.js', '/_next/static/chunks/lib-lazy.js']),
    );
  });

  it('then opens, and moves between pages, with no network at all', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    world.online = false;
    world.requests.length = 0;

    expect(await (await world.request('/pdf/tool/', { mode: 'navigate' })).text()).toContain(
      'Tool',
    );
    for (const name of ['main.js', 'page.js', 'tool.js', 'lib-lazy.js', 'app.css']) {
      const response = await world.request(`/_next/static/chunks/${name}`);
      expect(response.status, name).toBe(200);
    }
    const data = await world.request('/pdf/tool/index.txt?_rsc=abc');
    expect(await data.text()).toBe('rsc tool');
  });

  it('is reported as not saved when one of its files cannot be fetched', async () => {
    const world = await installed();
    world.site.delete('/_next/static/chunks/lib-lazy.js');
    const status = await world.send({ type: 'visit', path: '/pdf/tool/' });
    expect(status.saved).toBe(false);
  });

  it('is not downloaded twice when the navigation has just stored it', async () => {
    const world = await installed();
    await world.request('/about/', { mode: 'navigate' });
    world.requests.length = 0;
    const status = await world.send({ type: 'visit', path: '/about/' });
    expect(status.saved).toBe(true);
    expect(world.requests.filter((path) => path === '/about/')).toEqual([]);
  });

  it('keeps reporting an earlier save when visited again offline', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    world.online = false;
    expect((await world.send({ type: 'visit', path: '/pdf/tool/' })).saved).toBe(true);
    expect((await world.send({ type: 'visit', path: '/about/' })).saved).toBe(false);
  });

  it('reads chunk names with awkward characters out of the note', async () => {
    // Content hashes use "-", "_" and "~", and can put two hyphens side by side.
    const world = await installed();
    const odd = '/_next/static/chunks/0a--b_c~d-.js';
    world.site.set(odd, 'odd');
    world.site.set('/odd/', html('Odd', `\n<!--offline {"assets":["${odd}"],"engines":[]}-->`));
    expect((await world.send({ type: 'visit', path: '/odd/' })).saved).toBe(true);
    expect(world.keys(STATIC)).toContain(odd);
  });

  it('must be a plain site path', async () => {
    const world = await installed();
    for (const path of ['https://evil.test/', '//evil.test/', '/a?b', '/_next/static/x', 42]) {
      expect((await world.send({ type: 'visit', path })).saved).toBe(false);
    }
  });

  it('tells in-app navigation to load the document when the target is not saved', async () => {
    const world = await installed();
    world.online = false;
    const response = await world.request('/about/index.txt?_rsc=abc');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html');
    expect(await response.text()).toBe('');
  });
});

describe('hashed files', () => {
  it('are fetched once and then served from the cache', async () => {
    const world = await installed();
    world.site.set('/_next/static/chunks/extra.js', 'extra');
    expect(await (await world.request('/_next/static/chunks/extra.js')).text()).toBe('extra');
    world.online = false;
    expect(await (await world.request('/_next/static/chunks/extra.js?v=2')).text()).toBe('extra');
  });

  it('reach a worker without the stored address, so it keeps its own', async () => {
    const world = await installed();
    world.site.set('/_next/static/chunks/worker.js', 'work');
    const address = '/_next/static/chunks/worker.js#params=%5B1%5D';
    const first = await world.request(address, { destination: 'worker' });
    const again = await world.request(address, { destination: 'worker' });
    // Not the stored object: a fresh response, which has no address of its own.
    expect(again).not.toBe(await world.stores.get(STATIC).get('/_next/static/chunks/worker.js'));
    expect(again.url).toBe('');
    expect(await first.text()).toBe('work');
    expect(await again.text()).toBe('work');
    expect(again.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('report a replaced deployment when a script is gone from the server', async () => {
    const world = await installed();
    const response = await world.request('/_next/static/chunks/gone.js', { clientId: 'tab-1' });
    expect(response.status).toBe(404);
    // Only the tab that asked is told; other tabs may be on the current build.
    expect(world.messages).toEqual([{ type: 'offline-stale', to: 'tab-1' }]);
    expect(world.keys(STATIC)).not.toContain('/_next/static/chunks/gone.js');
  });
});

describe('engines', () => {
  it('are saved on first use, with the rest of what they always need', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    await world.request('/vendor/pdfjs/worker.mjs');
    expect(world.keys(VENDOR)).toEqual(['/vendor/pdfjs/font.pfb', '/vendor/pdfjs/worker.mjs']);
    expect(world.messages).toContainEqual({ type: 'offline-changed' });
    expect((await world.send({ type: 'status', path: '/pdf/tool/' })).engines).toEqual({
      pdfjs: true,
    });

    world.online = false;
    expect(await (await world.request('/vendor/pdfjs/font.pfb')).text()).toBe(
      '/vendor/pdfjs/font.pfb',
    );
  });

  it('are fetched past the browser cache, so an upgrade never saves the old files', async () => {
    const world = await installed();
    await world.request('/vendor/pdfjs/worker.mjs');
    await world.request('/vendor/tesseract/core/simd.wasm');
    // The file the tool asked for, and the ones completeEngine fetched alongside.
    for (const file of [
      '/vendor/pdfjs/worker.mjs',
      '/vendor/pdfjs/font.pfb',
      '/vendor/tesseract/core/simd.wasm',
      '/vendor/tesseract/worker.js',
    ]) {
      expect(world.cacheModes.get(file), file).toEqual(['no-cache']);
    }
  });

  it('with several builds count as saved once one build is complete', async () => {
    const world = await installed();
    world.site.set(
      '/image/ocr/',
      html('OCR', '\n<!--offline {"assets":[],"engines":["tesseract"]}-->'),
    );
    const engine = async () =>
      (await world.send({ type: 'visit', path: '/image/ocr/' })).engines.tesseract;

    expect(await engine()).toBe(false);
    await world.request('/vendor/tesseract/core/simd.wasm');
    // The worker script was fetched alongside, but the core's other half is missing.
    expect(world.keys(VENDOR)).toEqual([
      '/vendor/tesseract/core/simd.wasm',
      '/vendor/tesseract/worker.js',
    ]);
    expect(await engine()).toBe(false);
    await world.request('/vendor/tesseract/core/simd.js');
    expect(await engine()).toBe(true);
    // The other build was never downloaded.
    expect(world.requests).not.toContain('/vendor/tesseract/core/plain.js');
  });
});

describe('what the worker leaves alone', () => {
  it('ignores writes, other origins, range requests, counting, error reports and its own script', async () => {
    const world = await installed();
    expect(await world.request('/_vercel/insights/view', { method: 'POST' })).toBeNull();
    expect(await world.request('/_vercel/insights/script.js')).toBeNull();
    expect(await world.request('/_reports/errors/', { method: 'POST' })).toBeNull();
    expect(await world.request('/_reports/errors/')).toBeNull();
    expect(await world.request('/_reports/reporter.0123456789abcdef.js')).toBeNull();
    expect(await world.request('/', { method: 'HEAD' })).toBeNull();
    expect(await world.request('https://elsewhere.test/x.js')).toBeNull();
    expect(
      await world.request('/vendor/tesseract/core/simd.wasm', { headers: { range: 'bytes=0-1' } }),
    ).toBeNull();
    expect(await world.request('/sw.js')).toBeNull();
  });

  it('never answers for robots.txt, the sitemap or the IndexNow key, online or offline', async () => {
    const world = await installed();
    const files = ['/robots.txt', '/sitemap.xml', ...INDEXNOW_KEY_FILES];
    for (const file of files) world.site.set(file, `server copy of ${file}`);
    world.requests.length = 0;

    for (const file of files) {
      expect(await world.request(file), file).toBeNull();
      expect(await world.request(file, { mode: 'navigate' }), file).toBeNull();
      expect(await world.request(`${file}?v=2`), file).toBeNull();
    }
    // With no connection the browser reports the failure itself: no stale
    // copy, and no offline page standing in for a file a crawler would read.
    world.online = false;
    for (const file of files) {
      expect(await world.request(file), file).toBeNull();
      expect(await world.request(file, { mode: 'navigate' }), file).toBeNull();
    }

    // The worker neither fetched them on its own nor kept anything.
    expect(world.requests).toEqual([]);
    for (const name of [PAGES, STATIC, VENDOR, MISC]) {
      for (const file of files) expect(world.keys(name), name).not.toContain(file);
    }
  });

  it('still serves page data and other root files, which only look similar', async () => {
    const world = await installed();
    world.site.set('/humans.txt', 'people');
    expect(await (await world.request('/index.txt?_rsc=abc')).text()).toBe('rsc home');
    expect(await (await world.request('/humans.txt')).text()).toBe('people');
    expect(await (await world.request('/search-index.json')).text()).toBe('{}');
  });

  it('keeps the last good copy of other root files for offline use', async () => {
    const world = await installed();
    await world.request('/search-index.json');
    world.online = false;
    expect(await (await world.request('/search-index.json')).text()).toBe('{}');
    await expect(world.request('/never-seen.json')).rejects.toThrow();
  });
});

describe('listing and removing', () => {
  it('lists fully saved pages with their titles, without the offline page', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    expect((await world.send({ type: 'list' })).pages).toEqual([
      { path: '/', title: 'Home · Site' },
      { path: '/pdf/tool/', title: 'Tool · Site' },
    ]);
  });

  it('forgets everything on request', async () => {
    const world = await installed();
    await world.send({ type: 'visit', path: '/pdf/tool/' });
    await world.request('/vendor/pdfjs/worker.mjs');
    expect(await world.send({ type: 'forget' })).toMatchObject({ ok: true });
    expect([...world.stores.keys()]).toEqual([]);
    expect((await world.send({ type: 'status', path: '/pdf/tool/' })).saved).toBe(false);
  });
});
