// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button, buttonClass, IconButton } from './Button';
import { NumberInput, Segmented, Select, Slider, TextInput, Toggle } from './controls';
import { FileName } from './FileName';
import { useRunShortcut } from './hooks';
import { ToolLayout } from './Pane';
import { PrintFooter, PrintInputs, printPage } from './PrintSheet';
import { StandingResult, type StandingResultProps } from './StandingResult';
import { ToolRuntimeProvider } from './tool-runtime';

/*
 * The small rules the kit keeps for every tool: a control is 44 px under a
 * finger, an action is not printed, a long file name can be read whole,
 * Ctrl/Cmd+Enter runs the tool only where it means that, and a printed page
 * says what was entered and where it came from.
 */

let root: Root;
let container: HTMLElement;
let keyboard = false;

const render = (element: ReturnType<typeof createElement>) => act(() => root.render(element));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  keyboard = false;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('hover') ? keyboard : false,
  })) as typeof window.matchMedia;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('touch targets', () => {
  const TOUCH_TALL = ['max-sm:min-h-11', 'pointer-coarse:min-h-11'];

  it('every button size is at least 44 px tall on a touch screen and on a narrow one', () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      for (const rule of TOUCH_TALL) expect(buttonClass('secondary', size)).toContain(rule);
    }
  });

  it('an icon button is a 44 px square there', () => {
    render(createElement(IconButton, { label: 'Remove', icon: null }));
    const classes = container.querySelector('button')?.className ?? '';
    expect(classes).toContain('max-sm:size-11');
    expect(classes).toContain('pointer-coarse:size-11');
  });

  it('form fields, switches, sliders and choices are 44 px there too', () => {
    const noop = () => undefined;
    render(
      createElement(
        'div',
        null,
        createElement(TextInput, { label: 'Name', value: '', onChange: noop }),
        createElement(NumberInput, { label: 'Width', value: 1, onChange: noop }),
        createElement(Select, {
          label: 'Format',
          value: 'a',
          onChange: noop,
          options: [{ value: 'a', label: 'A' }],
        }),
        createElement(Slider, { label: 'Quality', value: 1, min: 0, max: 2, onChange: noop }),
        createElement(Toggle, { label: 'Keep', checked: false, onChange: noop }),
        createElement(Segmented, {
          label: 'Mode',
          value: 'a',
          onChange: noop,
          options: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        }),
      ),
    );
    const tall = (element: Element | null | undefined) =>
      /pointer-coarse:(?:h|min-h)-11/.test(element?.className ?? '') &&
      /max-sm:(?:h|min-h)-11/.test(element?.className ?? '');
    for (const field of container.querySelectorAll('input:not([type="radio"]), select')) {
      const target = field.getAttribute('role') === 'switch' ? field.closest('label') : field;
      expect(tall(target), field.outerHTML.slice(0, 80)).toBe(true);
    }
    for (const choice of container.querySelectorAll('input[type="radio"]')) {
      expect(tall(choice.closest('label'))).toBe(true);
    }
  });
});

describe('words on actions', () => {
  it('an icon button with a caption shows its word on a wide screen and keeps its full name', () => {
    render(
      createElement(IconButton, { label: 'Paste from clipboard', caption: 'Paste', icon: null }),
    );
    const button = container.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Paste from clipboard');
    expect(button?.textContent).toBe('Paste');
    expect(button?.querySelector('span')?.className).toContain('max-lg:hidden');
    // The square gives way to the word's width.
    expect(button?.className).toContain('lg:w-auto!');
  });

  it('a button is never printed', () => {
    render(createElement(Button, null, 'Save'));
    expect(container.querySelector('button')?.className).toContain('print:hidden');
  });
});

describe('a file name', () => {
  const LONG = 'annual-report-for-the-whole-of-2026-final-version.pdf';

  /** jsdom lays nothing out: the widths a browser would report are stood in for. */
  function layOut(cut: boolean) {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(cut ? 400 : 100);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
  }

  it('that fits is plain text, with the whole name in the page', () => {
    layOut(false);
    render(createElement(FileName, { name: LONG }));
    expect(container.querySelector('button')).toBeNull();
    expect(container.textContent).toBe(LONG);
    // One run of text, not two halves.
    expect(container.querySelectorAll('span span')).toHaveLength(1);
  });

  it('that does not fit keeps its end in view, and opens when pressed', () => {
    layOut(true);
    render(createElement(FileName, { name: LONG }));
    const button = container.querySelector('button');
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    expect(button?.getAttribute('aria-label')).toBe(LONG);
    // Still the whole name for a screen reader and for find-in-page.
    expect(button?.textContent).toBe(LONG);
    const [start, end] = [...(button?.querySelectorAll('span') ?? [])];
    expect(start?.className).toContain('truncate');
    expect(end?.textContent).toBe('rsion.pdf');
    expect(end?.className).toContain('shrink-0');

    act(() => button?.click());
    const open = container.querySelector('button');
    expect(open?.getAttribute('aria-expanded')).toBe('true');
    expect(open?.textContent).toBe(LONG);
    expect(open?.querySelector('span')?.className).toContain('break-all');
    act(() => open?.click());
    expect(container.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('is never cut inside an emoji, and a short name is not split at all', () => {
    layOut(true);
    const name = `${'x'.repeat(20)}👩‍👩‍👧👍🏽.png`;
    render(createElement(FileName, { name }));
    expect(container.textContent).toBe(name);
    for (const part of container.querySelectorAll('span')) {
      expect(part.textContent).not.toMatch(/[\uD800-\uDBFF]$|^[\uDC00-\uDFFF]/);
    }
    render(createElement(FileName, { name: 'a.pdf' }));
    expect(container.querySelectorAll('span span, button span')).toHaveLength(1);
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('a.pdf');
  });
});

describe('Ctrl or Command with Enter', () => {
  let ran: number;
  let label: string | null;

  function Harness({ enabled = true }: { enabled?: boolean }) {
    label = useRunShortcut(enabled ? () => void (ran += 1) : undefined);
    return createElement(
      ToolLayout,
      null,
      createElement('textarea', { 'data-plain': '' }),
      createElement('form', null, createElement('input', { 'data-in-form': '' })),
      createElement('div', { role: 'menu' }, createElement('button', { 'data-in-menu': '' })),
    );
  }

  function keydown(target: EventTarget, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  }

  beforeEach(() => {
    ran = 0;
    label = null;
  });

  it('runs the tool from a field in it, and from the page when nothing has focus', () => {
    render(createElement(Harness));
    const field = container.querySelector('[data-plain]') as HTMLElement;
    expect(keydown(field).defaultPrevented).toBe(true);
    keydown(field, { ctrlKey: false, metaKey: true });
    keydown(document.body);
    expect(ran).toBe(3);
  });

  it('is left alone in a form, a menu, and anywhere outside the tool', () => {
    const outside = document.createElement('input');
    document.body.append(outside);
    render(createElement(Harness));
    keydown(container.querySelector('[data-in-form]') as HTMLElement);
    keydown(container.querySelector('[data-in-menu]') as HTMLElement);
    expect(keydown(outside).defaultPrevented).toBe(false);
    expect(ran).toBe(0);
    outside.remove();
  });

  it('is left alone when a handler nearer the key has taken it, and without the modifier', () => {
    render(createElement(Harness));
    const field = container.querySelector('[data-plain]') as HTMLElement;
    field.addEventListener('keydown', (event) => event.preventDefault());
    keydown(field);
    keydown(document.body, { ctrlKey: false });
    keydown(document.body, { shiftKey: true });
    keydown(document.body, { repeat: true });
    expect(ran).toBe(0);
  });

  it('does nothing, and takes nothing, while the tool cannot run', () => {
    render(createElement(Harness, { enabled: false }));
    expect(keydown(document.body).defaultPrevented).toBe(false);
    expect(ran).toBe(0);
  });

  it('gives the keys for the tooltip only where a keyboard is likely', () => {
    render(createElement(Harness));
    expect(label).toBeNull();
    act(() => root.unmount());
    keyboard = true;
    root = createRoot(container);
    render(createElement(Harness));
    expect(label).toBe('Ctrl+Enter');
  });
});

describe('what stands in for the result bar until its code arrives', () => {
  it('is the bar’s own box: the headline, the file’s name, then the plain ways out', () => {
    render(
      createElement(
        StandingResult,
        {
          headline: 'Generated 1 password',
          detail: '20 B',
          name: 'passwords.txt',
        } as StandingResultProps,
        createElement('button', { type: 'button' }, 'Save'),
      ),
    );
    const box = container.querySelector('[data-result-standing]');
    expect(box?.textContent).toBe('Generated 1 password · 20 Bpasswords.txtSave');
    // The same frame as the bar, so that the swap is not seen and nothing below moves.
    for (const rule of ['rounded-lg', 'border-accent-line', 'p-3', 'sm:p-4']) {
      expect(box?.className).toContain(rule);
    }
    // Not the bar itself: nothing here claims to save by Ctrl+S or to be the result group.
    expect(box?.hasAttribute('data-result-bar')).toBe(false);
    expect(box?.querySelectorAll('button')).toHaveLength(1);
  });

  it('has no name line for figures, which have no file', () => {
    render(
      createElement(
        StandingResult,
        { headline: 'Monthly payment: 353.37' } as StandingResultProps,
        createElement('button', { type: 'button' }, 'Copy summary'),
      ),
    );
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });
});

describe('what only paper shows', () => {
  const runtime = { id: 'business/loan-calculator', title: 'Loan Calculator', host: 'x' };

  it('the inputs are a short list that the screen does not show', () => {
    render(
      createElement(PrintInputs, {
        inputs: [
          { label: 'Loan amount', value: '250000' },
          { label: 'Term', value: '25 years' },
        ],
      }),
    );
    const sheet = container.querySelector('[data-print-inputs]');
    expect(sheet?.className).toContain('hidden');
    expect(sheet?.className).toContain('print:block');
    expect([...container.querySelectorAll('dt')].map((term) => term.textContent)).toEqual([
      'Loan amount',
      'Term',
    ]);
    expect([...container.querySelectorAll('dd')].map((value) => value.textContent)).toEqual([
      '250000',
      '25 years',
    ]);
  });

  it('nothing is rendered for a form with nothing to list', () => {
    render(createElement(PrintInputs, { inputs: [] }));
    expect(container.innerHTML).toBe('');
  });

  it('the last line names the tool, the day and the page, with the settings only if asked', () => {
    vi.useFakeTimers({ now: new Date('2026-12-05T10:00:00Z') });
    window.history.replaceState(null, '', '/business/loan-calculator/?utm=x#amount=250000');
    const footer = (link: boolean) =>
      createElement(
        ToolRuntimeProvider,
        { value: runtime } as Parameters<typeof ToolRuntimeProvider>[0],
        createElement(PrintFooter, { link }),
      );
    render(footer(false));
    const line = () => container.querySelector('[data-print-footer]');
    expect(line()?.className).toContain('hidden');
    expect(line()?.className).toContain('print:block');
    expect(line()?.textContent).toContain('Worked out with Loan Calculator on ');
    expect(line()?.textContent).toMatch(/2026/);
    // The bare page: no query string and no fragment.
    expect(line()?.textContent).toContain(`${window.location.origin}/business/loan-calculator/`);
    expect(line()?.textContent).not.toContain('amount=');
    expect(line()?.textContent).not.toContain('utm');

    render(footer(true));
    expect(line()?.textContent).toContain('#amount=250000');
    vi.useRealTimers();
  });

  it('the address is read again when the print dialog opens', () => {
    window.history.replaceState(null, '', '/calc/x/#a=1');
    render(createElement(PrintFooter, { link: true }));
    window.history.replaceState(null, '', '/calc/x/#a=2');
    act(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    expect(container.textContent).toContain('#a=2');
    expect(container.textContent).toContain('Worked out on ');
  });

  it('printing asks the browser for its print dialog and nothing else', () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    printPage();
    expect(print).toHaveBeenCalledTimes(1);
  });
});
