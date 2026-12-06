// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Readout as ReadoutData } from '@/lib/readout';
import { Readout } from './Readout';
import { ReadoutStatus } from './ReadoutStatus';

/*
 * How figures and tables leave a readout: a figure copies itself, a table
 * goes to the clipboard as cells and to a file as CSV, and every copy button
 * says in words what it copies. All of it stays on the device: the clipboard
 * and a download are the only things asked of the browser.
 */

let root: Root;
let container: HTMLElement;
let copied: string[];
let saved: { name: string; blob: Blob }[];

const loan: ReadoutData = {
  sections: [
    {
      kind: 'stats',
      stats: [
        { label: 'Monthly payment', value: '1,535.22' },
        { label: 'Total interest', value: '210,565.62', hint: '84% of the loan' },
      ],
    },
    {
      kind: 'rows',
      title: 'Hashes',
      rows: [
        { label: 'SHA-256', value: 'ab12', copy: true },
        { label: 'Length', value: '4' },
      ],
    },
    { kind: 'code', title: 'Payload', text: '{"a":1}' },
    {
      kind: 'table',
      title: 'Year by year',
      columns: ['Year', 'Interest', 'Note'],
      rows: [
        ['1', '13,630.39', '=SUM(A1)'],
        ['2', '13,360.08', 'second, year'],
      ],
      numeric: [0, 1],
    },
  ],
};

const nameOf = (element: Element) =>
  element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string) => buttons().find((element) => nameOf(element) === name);

async function click(element: Element | undefined) {
  if (!element) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  copied = [];
  saved = [];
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
  act(() => root.render(createElement(Readout, { data: loan })));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('a figure', () => {
  it('is a button that copies its value, named for what it copies', async () => {
    const figure = button('Copy Monthly payment, 1,535.22');
    // What is seen is in what is announced.
    expect(figure?.textContent).toBe('1,535.22');
    await click(figure);
    expect(copied).toEqual(['1,535.22']);
    await click(button('Copy Total interest, 210,565.62'));
    expect(copied).toEqual(['1,535.22', '210,565.62']);
  });

  it('stays a term and its definition for a screen reader', () => {
    const term = [...container.querySelectorAll('dt')].find(
      (element) => element.textContent === 'Monthly payment',
    );
    expect(term?.nextElementSibling?.tagName).toBe('DD');
    expect(term?.nextElementSibling?.textContent).toBe('1,535.22');
    expect(container.textContent).toContain('84% of the loan');
  });

  it('does not throw where the clipboard is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
    document.execCommand = () => false;
    await click(button('Copy Monthly payment, 1,535.22'));
    expect(copied).toEqual([]);
  });
});

describe('copy buttons', () => {
  it('carry the word Copy, and a name that says what they copy', async () => {
    const row = button('Copy SHA-256');
    expect(row?.textContent).toBe('Copy');
    await click(row);
    const block = button('Copy Payload');
    expect(block?.textContent).toBe('Copy');
    await click(block);
    expect(copied).toEqual(['ab12', '{"a":1}']);
  });

  it('are only on the rows that ask for one', () => {
    expect(button('Copy Length')).toBeUndefined();
  });
});

describe('a table', () => {
  it('copies as tab-separated cells, header first, with formulas made harmless', async () => {
    const copy = button('Copy table: Year by year');
    expect(copy?.textContent).toBe('Copy table');
    await click(copy);
    expect(copied).toEqual([
      "Year\tInterest\tNote\n1\t13,630.39\t'=SUM(A1)\n2\t13,360.08\tsecond, year",
    ]);
  });

  it('saves as a CSV file named after the table, made on the device', async () => {
    const save = button('Save CSV: Year by year');
    expect(save?.textContent).toBe('Save CSV');
    await click(save);
    expect(saved.map((file) => [file.name, file.blob.type])).toEqual([
      ['year-by-year.csv', 'text/csv;charset=utf-8'],
    ]);
    const text = new TextDecoder().decode((await saved[0]?.blob.arrayBuffer()) ?? new Uint8Array());
    expect(text).toBe(
      'Year,Interest,Note\r\n1,"13,630.39",\'=SUM(A1)\r\n2,"13,360.08","second, year"\r\n',
    );
  });

  it('prints whole: on paper it has no scroll box and its heading row does not float', () => {
    const region = container.querySelector('[role="region"]');
    expect(region?.className).toContain('print:max-h-none');
    expect(region?.className).toContain('print:overflow-visible');
    expect(container.querySelector('thead')?.className).toContain('print:static');
    // The actions are buttons, and buttons are not printed.
    expect(button('Copy table: Year by year')?.className).toContain('print:hidden');
  });

  it('has its actions with no title too', () => {
    act(() =>
      root.render(
        createElement(Readout, {
          data: { sections: [{ kind: 'table', columns: ['A'], rows: [['1']] }] },
        }),
      ),
    );
    expect(button('Copy table')).toBeDefined();
    expect(button('Save CSV')).toBeDefined();
  });
});

/*
 * The verdict is heard: the summary is a live region, and `ReadoutStatus` keeps
 * one mounted while results come and go.
 */

const data: ReadoutData = {
  summary: { tone: 'ok', text: 'Valid until 2031.' },
  sections: [{ kind: 'stats', stats: [{ label: 'Algorithm', value: 'HS256' }] }],
};

const statuses = () => container.querySelectorAll('[role="status"]');

describe('Readout', () => {
  it('makes its summary a live region', () => {
    act(() => root.render(createElement(Readout, { data })));
    expect(statuses()).toHaveLength(1);
    expect(statuses()[0]?.textContent).toContain('Valid until 2031.');
  });
});

describe('ReadoutStatus', () => {
  it('is in the page, empty, before there is a result, and filled in place when one comes', () => {
    act(() => root.render(createElement(ReadoutStatus, {})));
    const region = statuses()[0];
    expect(region?.textContent).toBe('');
    act(() => root.render(createElement(ReadoutStatus, { summary: data.summary })));
    expect(statuses()).toHaveLength(1);
    expect(statuses()[0]).toBe(region);
    expect(region?.textContent).toContain('Valid until 2031.');
  });

  it('announces a fallback, unseen, for a result with no summary', () => {
    act(() => root.render(createElement(ReadoutStatus, { fallback: 'Monthly payment: 1,199.10' })));
    const hidden = statuses()[0]?.querySelector('.sr-only');
    expect(hidden?.textContent).toBe('Monthly payment: 1,199.10');
  });

  it('with a Readout given the rest of the result, says the summary once', () => {
    act(() =>
      root.render(
        createElement('div', null, [
          createElement(ReadoutStatus, { key: 'status', summary: data.summary }),
          createElement(Readout, { key: 'readout', data: { ...data, summary: undefined } }),
        ]),
      ),
    );
    expect(statuses()).toHaveLength(1);
    expect(container.textContent?.split('Valid until 2031.')).toHaveLength(2);
    expect(container.textContent).toContain('HS256');
  });
});
