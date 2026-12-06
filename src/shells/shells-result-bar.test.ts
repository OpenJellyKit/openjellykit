// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { field, type Fields } from '@/lib/fields';
import type { Readout } from '@/lib/readout';
import { preloadResultBar, ToolRuntimeProvider } from '@/ui';
import { CalculatorShell, type CalculatorShellProps } from './CalculatorShell';
import { FileConverterShell } from './FileConverterShell';
import { GeneratorShell } from './GeneratorShell';
import { InspectorShell } from './InspectorShell';
import { VisualShell, type VisualShellProps } from './VisualShell';

/*
 * The result bar as each shell fills it: what it says was made, what Save,
 * Copy and Print hand to the browser, and which button is the filled one.
 * How it looks and behaves in each browser is e2e/result-bar-2.spec.ts.
 */

let root: Root;
let container: HTMLElement;
let copied: string[];
let saved: { name: string; blob: Blob }[];

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
}

async function render(element: ReactElement, runtime?: { id: string; title: string }) {
  act(() =>
    root.render(
      createElement(
        ToolRuntimeProvider,
        { value: runtime ? { ...runtime, host: runtime.id } : null } as Parameters<
          typeof ToolRuntimeProvider
        >[0],
        element,
      ),
    ),
  );
  await settle();
}

const nameOf = (element: Element) =>
  element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string | RegExp) =>
  buttons().find((element) =>
    typeof name === 'string' ? nameOf(element) === name : name.test(nameOf(element)),
  );
const bar = () => container.querySelector<HTMLElement>('[data-result-bar]');
const headline = () => bar()?.querySelector('h3')?.textContent;
const filled = () => buttons().filter((element) => element.className.includes('bg-accent '));

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('nothing to click');
  act(() => (element as HTMLElement).click());
  await settle();
}

function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  copied = [];
  saved = [];
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
  const urls = new Map<string, Blob>();
  let next = 0;
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:test/${++next}`;
    urls.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = urls.get(this.href);
    if (this.download && blob) saved.push({ name: this.download, blob });
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  preloadResultBar();
  await settle();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('GeneratorShell', () => {
  let made = 0;
  const generator = (extra: object = {}) =>
    createElement(GeneratorShell, {
      noun: 'code',
      filename: 'codes.txt',
      generate: () => `code-${++made}`,
      ...extra,
    });

  beforeEach(() => {
    made = 0;
  });

  it('puts Save, Copy under the value, says what was made, and Save is the filled button', async () => {
    await render(generator());
    expect(bar()?.getAttribute('aria-label')).toBe('Save, copy or share');
    expect(headline()).toBe('Generated 1 code');
    expect(filled().map(nameOf)).toEqual(['Save codes.txt, 6 B']);
    await click(button('Save codes.txt, 6 B'));
    expect(saved.map((file) => file.name)).toEqual(['codes.txt']);
    expect(await saved[0]?.blob.text()).toBe('code-1');
    await click(button('Copy'));
    expect(copied).toEqual(['code-1']);
  });

  it('the run button gives the fill to Save, and Ctrl+Enter presses it', async () => {
    await render(generator());
    const run = button('Generate new code');
    expect(run?.className).not.toContain('bg-accent ');
    expect(run?.getAttribute('aria-keyshortcuts')).toBe('Control+Enter Meta+Enter');
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle();
    expect(container.querySelector('output')?.textContent).toBe('code-2');
  });

  it('several values: each has a Copy with its word, and the bar copies all', async () => {
    await render(generator({ bulk: { default: 3, max: 10 } }));
    expect(headline()).toBe('Generated 3 codes');
    expect(button('Copy code 2')?.textContent).toBe('Copy');
    await click(button('Copy all'));
    expect(copied).toEqual(['code-1\ncode-2\ncode-3']);
  });

  it('a tool can word the headline itself', async () => {
    await render(
      generator({
        headline: (values: readonly string[]) => `${values[0]?.length}-character code`,
      }),
    );
    expect(headline()).toBe('6-character code');
  });

  it('with no value to save there is no bar, and the run button is the filled one', async () => {
    await render(
      generator({
        generate: () => {
          throw new Error('impossible');
        },
      }),
    );
    expect(bar()).toBeNull();
    expect(filled().map(nameOf)).toEqual(['Generate new code']);
  });
});

describe('CalculatorShell', () => {
  const fields = {
    amount: field.number('Loan amount', 1000, {}),
    years: field.number('Term', 2, { unit: 'years' }),
  } satisfies Fields;
  const compute = (values: { amount: number; years: number }): Readout => ({
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: 'Monthly payment', value: (values.amount / (values.years * 12)).toFixed(2) },
          { label: 'Payments', value: String(values.years * 12) },
        ],
      },
      { kind: 'table', title: 'Schedule', columns: ['Month'], rows: [['1'], ['2']] },
    ],
  });
  const calculator = (extra: Partial<CalculatorShellProps<typeof fields>> = {}) =>
    createElement(CalculatorShell<typeof fields>, { fields, compute, ...extra });
  const runtime = { id: 'business/loan-calculator', title: 'Loan Calculator' };

  it('says the first figure, and Copy summary is the filled button', async () => {
    await render(calculator(), runtime);
    expect(bar()?.getAttribute('aria-label')).toBe('Copy, share or print');
    expect(headline()).toBe('Monthly payment: 41.67');
    expect(filled().map(nameOf)).toEqual(['Copy summary']);
  });

  it('Copy summary gives the tool, the inputs, the figures and the link, and no table', async () => {
    window.history.replaceState(null, '', '/business/loan-calculator/#amount=1000');
    await render(calculator(), runtime);
    await click(button('Copy summary'));
    expect(copied).toEqual([
      [
        'Loan Calculator',
        'Inputs\nLoan amount: 1000\nTerm: 2 years',
        'Monthly payment: 41.67\nPayments: 24',
        window.location.href,
      ].join('\n\n'),
    ]);
    expect(copied[0]).not.toContain('Schedule');
  });

  it('a calculator whose inputs stay out of the address puts no link in the summary', async () => {
    await render(calculator({ persist: 'none' }), runtime);
    await click(button('Copy summary'));
    expect(copied[0]).not.toContain('http');
    expect(container.querySelector('[data-print-footer]')?.textContent).not.toContain('#');
  });

  it('Print asks for the print dialog, and paper gets the inputs as a list, not the form', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    await render(calculator(), runtime);
    await click(button('Print'));
    expect(print).toHaveBeenCalledTimes(1);
    const sheet = container.querySelector('[data-print-inputs]');
    expect(sheet?.textContent).toContain('Loan amount');
    expect(sheet?.textContent).toContain('2 years');
    const form = container.querySelector('section[aria-label="Inputs"]');
    expect(form?.className).toContain('print:hidden');
    expect(bar()?.className).toContain('print:hidden');
    expect(container.querySelector('[data-print-footer]')?.textContent).toContain(
      'Worked out with Loan Calculator on ',
    );
  });

  it('a tool can word the headline, and an impossible calculation has no bar', async () => {
    await render(calculator({ headline: () => '41.67 a month for 2 years' }));
    expect(headline()).toBe('41.67 a month for 2 years');
    await render(
      calculator({
        compute: () => {
          throw new Error('no');
        },
      }),
    );
    expect(bar()).toBeNull();
  });
});

describe('InspectorShell', () => {
  const inspect = ({ text }: { text: string }): Readout => ({
    summary: { tone: 'ok', text: 'Counted' },
    sections: [
      { kind: 'stats', stats: [{ label: 'Words', value: String(text.split(/\s+/).length) }] },
    ],
  });
  const inspector = (extra: object = {}) =>
    createElement(InspectorShell, { inspect, delayMs: 0, ...extra });
  const write = async (value: string) => {
    type(container.querySelector('textarea') as HTMLTextAreaElement, value);
    await settle();
  };

  it('has no bar until there is a readout', async () => {
    await render(inspector());
    expect(bar()).toBeNull();
  });

  it('offers the readout as a report: saved as text, named after the tool, and copied', async () => {
    await render(inspector(), { id: 'text/word-counter', title: 'Word Counter' });
    await write('one two three');
    expect(headline()).toBe('Words: 3');
    await click(button(/^Save word-counter-report\.txt/));
    expect(saved.map((file) => file.name)).toEqual(['word-counter-report.txt']);
    expect(await saved[0]?.blob.text()).toBe('Counted\n\nWords: 3');
    await click(button('Copy report'));
    expect(copied).toEqual(['Counted\n\nWords: 3']);
  });

  it('takes its file name and headline from the tool when given', async () => {
    await render(
      inspector({
        report: { filename: 'count.txt', headline: (readout: Readout) => readout.summary?.text },
      }),
    );
    await write('one');
    expect(headline()).toBe('Counted');
    expect(button(/^Save count\.txt/)).toBeDefined();
  });

  it('takes the bar away with the input, and when the input cannot be read', async () => {
    await render(inspector());
    await write('one');
    expect(bar()).not.toBeNull();
    await write('');
    expect(bar()).toBeNull();
    await render(
      inspector({
        inspect: () => {
          throw new Error('unreadable');
        },
      }),
    );
    await write('x');
    expect(bar()).toBeNull();
  });

  it('input actions carry a word for wide screens and keep their full names', async () => {
    await render(inspector({ input: { sample: 'a b' } }));
    expect(button('Load sample input')?.textContent).toBe('Sample');
    expect(button('Paste from clipboard')?.textContent).toBe('Paste');
    expect(button('Clear input')?.textContent).toBe('Clear');
  });
});

describe('VisualShell, for a thing CSS draws', () => {
  const fields = { angle: field.number('Angle', 90, {}) } satisfies Fields;
  const visual = (extra: Partial<VisualShellProps<typeof fields>> = {}) =>
    createElement(VisualShell<typeof fields>, {
      fields,
      persist: 'none',
      preview: () => createElement('div', { role: 'img', 'aria-label': 'Gradient' }),
      code: (values: { angle: number }) => [
        {
          label: 'CSS',
          text: `background: linear-gradient(${values.angle}deg, red, blue);`,
          filename: 'gradient.css',
        },
        { label: 'Tailwind', text: 'bg-linear-90' },
      ],
      ...extra,
    });

  it('the first snippet is the result: Save, Copy, and what is ready', async () => {
    await render(visual());
    expect(headline()).toBe('CSS ready');
    await click(button(/^Save gradient\.css/));
    expect(saved.map((file) => file.name)).toEqual(['gradient.css']);
    expect(await saved[0]?.blob.text()).toBe('background: linear-gradient(90deg, red, blue);');
  });

  it('every snippet keeps a Copy and a Save with their words, named for what they act on', async () => {
    await render(visual());
    const copies = buttons().filter((element) => nameOf(element) === 'Copy CSS');
    // One in the bar, one on the snippet itself.
    expect(copies).toHaveLength(2);
    expect(copies.every((element) => element.textContent === 'Copy')).toBe(true);
    expect(button('Copy Tailwind')?.textContent).toBe('Copy');
    expect(button('Save gradient.css')?.textContent).toBe('Save');
    await click(button('Copy Tailwind'));
    expect(copied).toEqual(['bg-linear-90']);
  });

  it('extra exports sit under the caret beside Save', async () => {
    await render(
      visual({
        exports: () => [
          {
            label: 'Download SVG',
            filename: 'gradient.svg',
            mime: 'image/svg+xml',
            build: () => '<svg/>',
          },
        ],
      }),
    );
    await click(button('More ways to save'));
    const items = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((item) => item.textContent)).toEqual(['Download SVG']);
    await click(items[0]);
    expect(saved.map((file) => [file.name, file.blob.type])).toEqual([
      ['gradient.svg', 'image/svg+xml;charset=utf-8'],
    ]);
  });

  it('a tool can word the headline itself', async () => {
    await render(
      visual({ headline: (values: { angle: number }) => `Gradient at ${values.angle}°` }),
    );
    expect(headline()).toBe('Gradient at 90°');
  });

  it('repaints a canvas when parent state changes after a counted paint, without looping', async () => {
    const context = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
      callback(new Blob(['png'], { type: 'image/png' })),
    );
    const drawn: string[] = [];
    const paintShell = (layer: string) =>
      createElement(VisualShell<typeof fields>, {
        fields,
        persist: 'none',
        canvas: {
          size: () => ({ width: 20, height: 20 }),
          draw: () => {
            drawn.push(layer);
          },
        },
      });
    await render(paintShell('base'));
    expect(drawn).toEqual(['base']);
    await render(paintShell('with-overlay'));
    expect(drawn).toEqual(['base', 'with-overlay']);
  });
});

describe('FileConverterShell', () => {
  async function addFiles(...names: string[]) {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    const files = names.map((name) => new File(['1234'], name, { type: 'application/pdf' }));
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    act(() => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
  }
  const output = (name: string) => ({
    name,
    blob: new Blob(['made'], { type: 'application/pdf' }),
  });

  it('a tool words the headline of a run that finished whole, and the detail with it', async () => {
    await render(
      createElement(FileConverterShell, {
        mode: 'combine',
        actionLabel: 'Merge PDFs',
        combine: async () => output('merged.pdf'),
        headline: ({ inputs, outputs }) => ({
          headline: `Merged ${inputs.length} files into ${outputs.length} PDF`,
          detail: '21 pages',
        }),
      }),
    );
    await addFiles('a.pdf', 'b.pdf');
    await click(button('Merge PDFs'));
    const parts = [...(bar()?.querySelectorAll('h3 span') ?? [])].map((part) => part.textContent);
    expect(parts).toContain('Merged 2 files into 1 PDF');
    expect(parts).toContain('21 pages');
  });

  it('a headline with no detail keeps the shell’s account of the sizes', async () => {
    await render(
      createElement(FileConverterShell, {
        actionLabel: 'Compress',
        convert: async (file: File) => output(file.name),
        headline: ({ outputs }) => `${outputs.length} PDFs compressed`,
      }),
    );
    await addFiles('a.pdf', 'b.pdf');
    await click(button('Compress'));
    expect(headline()).toContain('2 PDFs compressed');
    expect(headline()).toContain('8 B → 8 B');
  });

  it('a run that lost a file is reported by the shell, whatever the tool would say', async () => {
    const fields = {
      format: field.select('Format', { png: 'PNG', jpg: 'JPG' }, 'png'),
    } satisfies Fields;
    await render(
      createElement(FileConverterShell<typeof fields>, {
        fields,
        actionLabel: 'Compress',
        convert: async (file: File) => {
          if (file.name === 'b.pdf') throw new Error('broken');
          return output(file.name);
        },
        headline: () => 'All compressed',
      }),
    );
    await addFiles('a.pdf', 'b.pdf');
    await click(button('Compress'));
    expect(headline()).toContain('1 of 2 files done');
    expect(headline()).not.toContain('All compressed');

    // Changing an option afterwards marks the result stale without letting the
    // tool's headline hide that a file failed.
    const select = container.querySelector<HTMLSelectElement>('select');
    act(() => {
      if (!select) throw new Error('no select');
      select.value = 'jpg';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(headline()).toContain('Made with your earlier settings.');
    expect(headline()).toContain('1 of 2 files done');
    expect(headline()).not.toContain('All compressed');
  });

  it('when an option changes after a run, the headline still describes what was made', async () => {
    const fields = {
      format: field.select('Format', { png: 'PNG', jpg: 'JPG' }, 'png'),
    } satisfies Fields;
    await render(
      createElement(FileConverterShell<typeof fields>, {
        fields,
        actionLabel: 'Convert',
        convert: async (file: File, options) => output(`${file.name}.${options.format}`),
        headline: ({ outputs, options }) =>
          `${outputs.length} saved as ${options.format.toUpperCase()}`,
      }),
    );
    await addFiles('a.pdf');
    await click(button('Convert'));
    expect(headline()).toContain('1 saved as PNG');

    const select = container.querySelector<HTMLSelectElement>('select');
    act(() => {
      if (!select) throw new Error('no select');
      select.value = 'jpg';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(headline()).toContain('Made with your earlier settings.');
    expect(headline()).toContain('1 saved as PNG');
    expect(headline()).not.toContain('JPG');
  });

  it('each finished file has a Save with its word and the file’s name', async () => {
    await render(
      createElement(FileConverterShell, {
        actionLabel: 'Compress',
        convert: async (file: File) => output(`small-${file.name}`),
      }),
    );
    await addFiles('a.pdf', 'b.pdf');
    await click(button('Compress'));
    const row = button('Save small-a.pdf');
    expect(row?.textContent).toBe('Save');
    await click(row);
    expect(saved.map((file) => file.name)).toEqual(['small-a.pdf']);
  });

  it('Ctrl+Enter runs it once there are files, and the buttons say so', async () => {
    const convert = vi.fn(async (file: File) => output(file.name));
    await render(createElement(FileConverterShell, { actionLabel: 'Compress', convert }));
    const press = () =>
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            metaKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    press();
    await settle();
    expect(convert).not.toHaveBeenCalled();
    await addFiles('a.pdf');
    expect(button('Compress')?.getAttribute('aria-keyshortcuts')).toBe('Control+Enter Meta+Enter');
    press();
    await settle();
    expect(convert).toHaveBeenCalledTimes(1);
    expect(button('Compress again')?.getAttribute('aria-keyshortcuts')).toBeNull();
  });
});
