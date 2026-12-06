// @vitest-environment jsdom
/* eslint-disable react-hooks/globals, react/no-children-prop -- test probes: they hand a hook's state out to the test, and this file has no JSX */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { storageKey } from '@/lib/storage';
import { useFieldValues, useStoredState, type FieldState, type FieldValuesOptions } from './hooks';
import { useInputLimits, type InputLimits } from './input-limits';
import { ToolRuntimeProvider, type ToolRuntime } from './tool-runtime';

/*
 * How a set of options gets its starting values, and how that interacts with
 * state kept in the address. This is the behaviour every shell and every
 * custom layout shares, so it is tested once, here, with a real DOM.
 */

const fields = {
  direction: field.segmented('Direction', { encode: 'Encode', decode: 'Decode' }, 'encode'),
  width: field.number('Width', 80, { min: 20, max: 200 }),
  wrap: field.toggle('Wrap'),
} satisfies Fields;

type Values = FieldValues<typeof fields>;

const preset: ToolRuntime = {
  id: 'code/sample-decoder',
  title: 'Sample Decoder',
  host: 'code/sample',
  initialValues: { direction: 'decode' },
};

let root: Root;
let container: HTMLElement;
let state: FieldState<typeof fields>;

function Probe({ options }: { options: FieldValuesOptions<typeof fields> }) {
  state = useFieldValues(fields, options);
  return null;
}

function mount(
  options: FieldValuesOptions<typeof fields> = {},
  runtime: ToolRuntime | null = null,
) {
  act(() => {
    root.render(
      createElement(ToolRuntimeProvider, {
        value: runtime,
        children: createElement(Probe, { options }),
      }),
    );
  });
}

/** Lets the debounced write to the address happen. */
const settle = () => act(() => vi.advanceTimersByTime(250));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/code/sample/');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('starting values', () => {
  it('are the defaults on an ordinary route', () => {
    mount();
    expect(state.values).toEqual({ direction: 'encode', width: 80, wrap: false });
    expect(state.pristine).toBe(true);
  });

  it('can be given by the caller', () => {
    mount({ initialValues: { width: 120 } });
    expect(state.values).toEqual({ direction: 'encode', width: 120, wrap: false });
    expect(state.pristine).toBe(true);
  });

  it('come from the preset on a preset route, over what the caller gives', () => {
    mount({ initialValues: { direction: 'encode', width: 120 } }, preset);
    expect(state.values).toEqual({ direction: 'decode', width: 120, wrap: false });
    expect(state.pristine).toBe(true);
  });

  it('are what reset returns to', () => {
    mount({}, preset);
    act(() => state.patch({ direction: 'encode', width: 150 }));
    expect(state.pristine).toBe(false);
    act(() => state.reset());
    expect(state.values).toEqual({ direction: 'decode', width: 80, wrap: false });
    expect(state.pristine).toBe(true);
  });

  it('ignore a preset value the form could not hold', () => {
    mount({}, { ...preset, initialValues: { direction: 'sideways', width: 9000, nonsense: 1 } });
    expect(state.values).toEqual({ direction: 'encode', width: 200, wrap: false });
  });
});

describe('state in the address', () => {
  const address = () => window.location.hash;

  it('stays out of the address unless asked', () => {
    mount();
    act(() => state.set('width', 150));
    settle();
    expect(address()).toBe('');
  });

  it('holds only what differs from the defaults on an ordinary route', () => {
    mount({ persist: 'hash' });
    act(() => state.set('width', 150));
    settle();
    expect(address()).toBe('#width=150');
    act(() => state.reset());
    settle();
    expect(address()).toBe('');
  });

  it('holds only what differs from the preset on a preset route', () => {
    mount({ persist: 'hash' }, preset);
    settle();
    // Opening the route changes nothing, so the address stays clean.
    expect(address()).toBe('');
    act(() => state.set('wrap', true));
    settle();
    expect(address()).toBe('#wrap=1');
  });

  it('records a preset value that was changed back to the host’s default', () => {
    mount({ persist: 'hash' }, preset);
    act(() => state.set('direction', 'encode'));
    settle();
    // Without this the link would reopen the preset in "decode": not what the person saw.
    expect(address()).toBe('#direction=encode');
  });

  it('reopens a shared link in the state it was copied in', () => {
    const seen: Values = { direction: 'decode', width: 64, wrap: true };
    window.history.replaceState(null, '', '/code/sample-decoder/#width=64&wrap=1');
    mount({ persist: 'hash' }, preset);
    expect(state.values).toEqual(seen);
    expect(state.pristine).toBe(false);
  });

  it('reads the same link differently on the host, where the starting point differs', () => {
    window.history.replaceState(null, '', '/code/sample/#width=64&wrap=1');
    mount({ persist: 'hash' });
    expect(state.values).toEqual({ direction: 'encode', width: 64, wrap: true });
  });

  it('follows the address when it changes under the page', () => {
    mount({ persist: 'hash' }, preset);
    act(() => {
      window.history.replaceState(null, '', '/code/sample-decoder/#width=33');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(state.values).toEqual({ direction: 'decode', width: 33, wrap: false });
  });

  it('keeps its values when an in-page link such as "Skip to content" changes the hash', () => {
    mount({ persist: 'hash' });
    act(() => state.set('width', 123));
    settle();
    expect(address()).toBe('#width=123');
    act(() => {
      window.history.pushState(null, '', '/code/sample/#main');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    settle();
    expect(state.values.width).toBe(123);
    // The address goes on holding the state, so a copied link still opens it.
    expect(address()).toBe('#width=123');
  });

  it('ignores an in-page anchor that happens to share a field name', () => {
    mount({ persist: 'hash' });
    act(() => state.set('width', 123));
    act(() => state.set('wrap', true));
    settle();
    act(() => {
      window.history.pushState(null, '', '/code/sample/#width');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    settle();
    expect(state.values).toMatchObject({ width: 123, wrap: true });
    expect(address()).toBe('#width=123&wrap=1');
  });

  it('leaves an in-page anchor in the address when there is no state to write', () => {
    window.history.replaceState(null, '', '/code/sample/#faq');
    mount({ persist: 'hash' });
    settle();
    expect(state.values.width).toBe(80);
    expect(address()).toBe('#faq');
    act(() => {
      window.history.pushState(null, '', '/code/sample/#main');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    settle();
    expect(address()).toBe('#main');
  });

  it('still treats an emptied hash as a return to the starting values', () => {
    mount({ persist: 'hash' });
    act(() => state.set('width', 123));
    settle();
    act(() => {
      window.history.pushState(null, '', '/code/sample/');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(state.values.width).toBe(80);
  });
});

describe('useInputLimits', () => {
  let limits: InputLimits;
  function LimitsProbe() {
    limits = useInputLimits();
    return null;
  }
  const mountLimits = (runtime: ToolRuntime | null) =>
    act(() => {
      root.render(
        createElement(ToolRuntimeProvider, {
          value: runtime,
          children: createElement(LimitsProbe),
        }),
      );
    });

  it('applies the defaults outside a tool page', () => {
    mountLimits(null);
    expect(limits.limits.maxTextBytes).toBe(5 * 1024 * 1024);
    expect(limits.checkText('hello')).toBeNull();
  });

  it('warns about a file at or over warnBytes, for every shell that takes one', () => {
    mountLimits({ ...preset, limits: { warnBytes: 50 } });
    expect(limits.warnFile({ name: 'big.bin', size: 50 })).toBe(
      'big.bin is 50 B. It may be slow, or more than this device has memory for.',
    );
    expect(limits.warnFile({ name: 'small.bin', size: 49 })).toBeNull();
    mountLimits(null);
    expect(limits.warnFile({ name: 'any.bin', size: 10 ** 9 })).toBeNull();
  });

  it('applies what the tool declares in meta.ts', () => {
    mountLimits({
      ...preset,
      files: { accept: ['.pdf'], minFiles: 1, maxFiles: 1 },
      limits: { maxTextBytes: 10, maxInputBytes: 100 },
    });
    expect(limits.checkText('twelve bytes')?.message).toBe(
      'That is 12 B of text. This tool works on up to 10 B.',
    );
    expect(limits.checkFile({ name: 'a.pdf', size: 101 })?.message).toBe(
      'a.pdf is 101 B. This tool takes files up to 100 B.',
    );
    expect(limits.checkTextFile({ name: 'a.txt', size: 11 })?.message).toBe(
      'a.txt is 11 B. This tool takes files up to 10 B.',
    );
    // One file at a time, because accepts.maxFiles says so.
    const taken = limits.admit([
      { name: 'a.pdf', size: 1 },
      { name: 'b.pdf', size: 1 },
    ]);
    expect(taken.accepted.map((file) => file.name)).toEqual(['a.pdf']);
    expect(taken.refused).toEqual(['This tool works on one file at a time. 1 file left out.']);
  });
});

describe('useStoredState', () => {
  let stored: unknown;

  function StoredProbe<T>({
    name,
    initial,
    validate,
  }: {
    name: string;
    initial: T;
    validate?: (value: unknown) => T;
  }) {
    [stored] = useStoredState(name, initial, validate);
    return null;
  }

  function mountStored<T>(name: string, initial: T, validate?: (value: unknown) => T) {
    act(() => {
      root.render(createElement(StoredProbe<T>, { name, initial, validate }));
    });
  }

  const put = (name: string, value: unknown) =>
    window.localStorage.setItem(storageKey(`pref.${name}`), JSON.stringify(value));

  afterEach(() => window.localStorage.clear());

  it('returns what an earlier visit stored', () => {
    put('code/x:size', 9);
    mountStored('code/x:size', 5);
    expect(stored).toBe(9);
  });

  it('starts from the initial value when the stored one has another type', () => {
    put('code/x:count', 'fast');
    mountStored('code/x:count', 5);
    expect(stored).toBe(5);
  });

  it('starts from the initial value when a stored object lacks a key or has another shape', () => {
    put('code/x:layout', { columns: 'three' });
    mountStored('code/x:layout', { columns: 2, wrap: true });
    expect(stored).toEqual({ columns: 2, wrap: true });
    put('code/x:list', { 0: 'a' });
    mountStored<string[]>('code/x:list', []);
    expect(stored).toEqual([]);
  });

  it('lets a preference with fixed values check membership', () => {
    put('code/x:mode', 'removed-option');
    const modes = ['fast', 'small'] as const;
    mountStored<(typeof modes)[number]>(
      'code/x:mode',
      'fast',
      (value) => modes.find((mode) => mode === value) ?? 'fast',
    );
    expect(stored).toBe('fast');
  });
});
