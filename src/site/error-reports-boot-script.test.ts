// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storageKey } from '@/lib/storage';
import { errorReportsBootScript } from './error-reports-boot-script';
import { ERROR_REPORTS_SETTING, reportCaughtError } from './error-reports-setting';

const SRC = '/_reports/reporter.0123456789abcdef.js';

type Held = { error: unknown; page: string; tool: string | null };
type State = { held: Held[]; allowed(): boolean; send?: (item: Held) => void };

declare global {
  interface Window {
    __errorReports?: State;
    __import?: (src: string) => Promise<unknown>;
  }
}

const listeners: [string, EventListenerOrEventListenerObject][] = [];
let imports: string[];

/**
 * Runs the boot script as the page would. Its one `import()` is pointed at a
 * recorder, since a test cannot fetch the chunk; nothing else is changed.
 */
function boot() {
  const source = errorReportsBootScript(SRC);
  expect(source.match(/\bimport\(/g)).toHaveLength(1);
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    listeners.push([type, listener as EventListenerOrEventListenerObject]);
    add(type, listener as EventListenerOrEventListenerObject, options);
  });
  window.__import = (src: string) => {
    imports.push(src);
    return new Promise(() => undefined);
  };
  // eslint-disable-next-line no-new-func -- runs the inline script as the page would, in a test only
  new Function(source.replace('import(', 'window.__import('))();
  vi.mocked(window.addEventListener).mockRestore();
  return window.__errorReports!;
}

function fail(error: unknown) {
  window.dispatchEvent(new ErrorEvent('error', { error, message: String(error) }));
}

function reject(reason: unknown) {
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
}

let webdriver: boolean;
let online: boolean;

beforeEach(() => {
  imports = [];
  webdriver = false;
  online = true;
  // jsdom has no navigator.webdriver; a browser driven by a test sets it to true.
  Object.defineProperty(Navigator.prototype, 'webdriver', {
    configurable: true,
    get: () => webdriver,
  });
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  localStorage.clear();
  document.body.innerHTML = '<section data-tool="text/case-converter"></section>';
});

afterEach(() => {
  for (const [type, listener] of listeners.splice(0)) window.removeEventListener(type, listener);
  delete window.__errorReports;
  Reflect.deleteProperty(Navigator.prototype, 'webdriver');
  vi.restoreAllMocks();
});

describe('the error-report boot script', () => {
  it('is valid on its own, so it cannot break the script beside it', () => {
    // eslint-disable-next-line no-new-func -- runs the inline script as the page would, in a test only
    expect(() => new Function(errorReportsBootScript(SRC))).not.toThrow();
  });

  it('fetches nothing until an error happens, then the chunk once', () => {
    const state = boot();
    expect(imports).toEqual([]);
    fail(new Error('one'));
    fail(new Error('two'));
    reject(new TypeError('three'));
    expect(imports).toEqual([SRC]);
    expect(state.held.map((item) => (item.error as Error).message)).toEqual([
      'one',
      'two',
      'three',
    ]);
    expect(state.held[0]).toMatchObject({ page: location.href, tool: 'text/case-converter' });
  });

  it('hands errors straight over once the chunk has started', () => {
    const state = boot();
    fail(new Error('held'));
    const sent: Held[] = [];
    state.send = (item) => sent.push(item);
    fail(new Error('handed over'));
    expect(sent.map((item) => (item.error as Error).message)).toEqual(['handed over']);
    expect(imports).toHaveLength(1);
  });

  it('holds at most five distinct errors, and a repeat only once', () => {
    const state = boot();
    const same = new Error('same');
    fail(same);
    fail(same);
    for (let index = 0; index < 9; index += 1) fail(new Error(`distinct ${index}`));
    expect(state.held).toHaveLength(5);
    expect(state.held.filter((item) => item.error === same)).toHaveLength(1);
  });

  it('ignores expected failures and anything without a stack', () => {
    const state = boot();
    const expected = new Error('Could not read holiday.pdf');
    expected.name = 'ToolError';
    fail(expected);
    fail('a string');
    fail(null);
    reject({ secret: 'jane' });
    reject(undefined);
    fail(
      Object.defineProperty({}, 'stack', {
        get: () => {
          throw new Error('hostile');
        },
      }),
    );
    expect(state.held).toEqual([]);
    expect(imports).toEqual([]);
  });

  it('records nothing and fetches nothing when switched off, offline or automated', () => {
    const state = boot();
    localStorage.setItem(storageKey(ERROR_REPORTS_SETTING), JSON.stringify('off'));
    fail(new Error('switched off'));
    localStorage.setItem(storageKey(ERROR_REPORTS_SETTING), JSON.stringify('send'));
    online = false;
    fail(new Error('offline'));
    online = true;
    webdriver = true;
    fail(new Error('automated'));
    expect(state.held).toEqual([]);
    expect(imports).toEqual([]);
    expect(state.allowed()).toBe(false);
    webdriver = false;
    expect(state.allowed()).toBe(true);
  });

  it('defaults to sending when storage cannot be read, as Settings does', () => {
    const state = boot();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(state.allowed()).toBe(true);
  });

  it('takes an error an error boundary caught', () => {
    const state = boot();
    reportCaughtError(new Error('caught by a boundary'));
    expect(state.held).toHaveLength(1);
    expect(imports).toEqual([SRC]);
  });
});

describe('reportCaughtError', () => {
  it('does nothing in a build without error reports', () => {
    expect(() => reportCaughtError(new Error('x'))).not.toThrow();
  });
});
