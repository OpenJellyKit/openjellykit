// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ToolRuntimeProvider, type ToolRuntime } from '@/ui';
import GuitarTuner from './Tool';

/*
 * This tool hosts presets (a bass tuner, a ukulele tuner, a pitch detector)
 * that open it with another tuning. Rendered as such a preset, it must start
 * with that tuning and its strings.
 */

let root: Root;
let container: HTMLElement;

function mount(initialValues: ToolRuntime['initialValues']) {
  act(() => {
    root.render(
      // eslint-disable-next-line react/no-children-prop -- a .test.ts file has no JSX, and the provider's type requires the prop
      createElement(ToolRuntimeProvider, {
        value: {
          id: 'media/some-preset',
          title: 'Preset',
          host: 'media/guitar-tuner',
          initialValues,
        },
        children: createElement(GuitarTuner),
      }),
    );
  });
}

const tuning = () => container.querySelector('select')?.value;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () => Promise.reject(new Error('not used')),
      enumerateDevices: () => Promise.resolve([]),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
  Object.defineProperty(window, 'AudioContext', { value: class {}, configurable: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('guitar-tuner as a preset host', () => {
  it('starts in standard guitar tuning by default', () => {
    mount(undefined);
    expect(tuning()).toBe('guitar-standard');
    expect(container.textContent).toContain('String 6: E2, 82.41 Hz');
  });

  it('starts as a four-string bass tuner', () => {
    mount({ tuning: 'bass-standard' });
    expect(tuning()).toBe('bass-standard');
    expect(container.textContent).toContain('String 4: E1, 41.20 Hz');
    expect(container.textContent).toContain('String 1: G2');
    expect(container.textContent).not.toContain('String 5');
  });

  it('starts as a ukulele tuner in GCEA', () => {
    mount({ tuning: 'ukulele-standard' });
    expect(tuning()).toBe('ukulele-standard');
    expect(container.textContent).toContain('String 4: G4');
    expect(container.textContent).toContain('String 1: A4, 440.0 Hz');
  });

  it('starts as a chromatic pitch detector with no strings, at a moved reference', () => {
    mount({ tuning: 'chromatic', a4: 442 });
    expect(tuning()).toBe('chromatic');
    expect(container.textContent).not.toContain('String 1');
    expect(container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')?.value).toBe(
      '442',
    );
  });
});
