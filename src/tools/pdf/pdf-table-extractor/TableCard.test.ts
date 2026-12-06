// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_COLUMNS, type PageResult, type Table } from './logic';
import type { TableState } from './run';
import { s } from './strings';
import { TableCard } from './TableCard';

/*
 * The grid controls of one table, driven through a real DOM the way someone
 * using only a keyboard corrects a detection.
 */

let root: Root;
let container: HTMLElement;

const PAGE: PageResult = {
  number: 1,
  width: 595,
  height: 842,
  lines: [],
  detected: [],
  status: 'tables',
  turned: 0,
  dropped: 0,
  truncated: false,
};

const START: Table = {
  grid: { left: 50, right: 420, top: 100, bottom: 200, columns: [160, 230, 300], rows: [130, 160] },
  ruled: false,
  header: false,
};

/** Every table the card has handed back, latest last. */
const changes: Table[] = [];
const latest = () => changes[changes.length - 1] ?? START;

function Host({ start = START }: { start?: Table }) {
  const [state, setState] = useState<TableState>({ id: 1, table: start, manual: false });
  return createElement(TableCard, {
    page: PAGE,
    index: 1,
    state,
    base: 'report',
    rowsFor: (cells: string[][]) => cells,
    onChange: (table: Table) => {
      changes.push(table);
      setState((previous) => ({ ...previous, table }));
    },
    onRemove: () => undefined,
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  changes.length = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(Host)));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function field(label: string): HTMLInputElement {
  const target = [...container.querySelectorAll('label')].find((l) => l.textContent === label);
  const input = target
    ? container.querySelector<HTMLInputElement>(`#${CSS.escape(target.htmlFor)}`)
    : null;
  if (!input) throw new Error(`no field ${label}`);
  return input;
}

/** Types text one character at a time, as a keyboard does, then leaves the field. */
function typeInto(label: string, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => field(label).focus());
  for (let i = 1; i <= text.length; i += 1) {
    act(() => {
      const input = field(label);
      setter?.call(input, text.slice(0, i));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  act(() => field(label).blur());
}

/** Sets the field's text step by step, as typing and deleting do, without leaving it. */
function edit(label: string, ...texts: string[]) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => field(label).focus());
  for (const text of texts) {
    act(() => {
      const input = field(label);
      setter?.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}

function key(label: string, name: string) {
  act(() => {
    field(label).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  });
}

describe('typed positions that are not applied', () => {
  it('applies nothing when the field is cleared and left', () => {
    edit(s.edgeRight, '4', '45', '4', '');
    act(() => field(s.edgeRight).blur());
    expect(changes).toEqual([]);
    expect(field(s.edgeRight).value).toBe('420');
  });

  it('applies nothing when the field holds letters and is left', () => {
    edit(s.edgeRight, '4', '45', '45x');
    act(() => field(s.edgeRight).blur());
    expect(changes).toEqual([]);
    expect(field(s.edgeRight).value).toBe('420');
  });

  it('puts the value in use back on Escape', () => {
    edit(s.edgeRight, '4', '45');
    key(s.edgeRight, 'Escape');
    expect(field(s.edgeRight).value).toBe('420');
    act(() => field(s.edgeRight).blur());
    expect(changes).toEqual([]);
  });

  it('refuses in words a guide typed past its neighbour', () => {
    edit(s.guide(1), '2', '25', '250');
    act(() => field(s.guide(1)).blur());
    expect(changes).toEqual([]);
    expect(field(s.guide(1)).value).toBe('160');
    expect(container.textContent).toContain(s.guideOutside(1, 52, 228));
  });

  it('refuses in words an edge typed in past a guide', () => {
    edit(s.edgeRight, '2', '25', '250');
    key(s.edgeRight, 'Enter');
    expect(changes).toEqual([]);
    expect(container.textContent).toContain(s.edgeOutside(302, 595));
  });
});

describe('typing positions', () => {
  it('moves the right edge without losing the guides on the way', () => {
    typeInto(s.edgeRight, '450');
    expect(latest().grid.right).toBe(450);
    expect(latest().grid.columns).toEqual([160, 230, 300]);
  });

  it('moves the bottom edge without losing the rows on the way', () => {
    typeInto(s.edgeBottom, '250');
    expect(latest().grid.bottom).toBe(250);
    expect(latest().grid.rows).toEqual([130, 160]);
  });

  it('moves a column guide to the typed position, the others staying put', () => {
    typeInto(s.guide(2), '250');
    expect(latest().grid.columns).toEqual([160, 250, 300]);
  });

  it('applies a typed position on Enter, before the field is left', () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => field(s.guide(3)).focus());
    for (const text of ['3', '35', '350']) {
      act(() => {
        setter?.call(field(s.guide(3)), text);
        field(s.guide(3)).dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    expect(latest().grid.columns).toEqual([160, 230, 300]);
    act(() => {
      field(s.guide(3)).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(latest().grid.columns).toEqual([160, 230, 350]);
  });

  it('applies an arrow-key step at once', () => {
    act(() => field(s.guide(1)).focus());
    act(() => {
      field(s.guide(1)).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
      );
    });
    expect(latest().grid.columns).toEqual([161, 230, 300]);
    act(() => {
      field(s.guide(1)).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
      );
    });
    expect(latest().grid.columns).toEqual([151, 230, 300]);
  });
});

describe('announcing changes', () => {
  const status = () =>
    [...container.querySelectorAll('[role="status"]')].map((node) => node.textContent).join(' ');

  it('announces the grid after a guide is nudged, removed or added', () => {
    expect(status()).toContain('160, 230, 300');
    act(() => {
      container.querySelector<HTMLButtonElement>(`[aria-label="${s.nudgeRight(2)}"]`)?.click();
    });
    expect(status()).toContain('160, 231, 300');
    act(() => {
      container.querySelector<HTMLButtonElement>(`[aria-label="${s.removeGuide(1)}"]`)?.click();
    });
    expect(status()).toContain('3 columns');
    expect(status()).toContain('231, 300');
  });
});

describe('keyboard focus', () => {
  it('keeps focus in the guide list when a guide is removed', () => {
    const remove = container.querySelector<HTMLButtonElement>(`[aria-label="${s.removeGuide(3)}"]`);
    act(() => remove?.focus());
    act(() => remove?.click());
    expect(latest().grid.columns).toEqual([160, 230]);
    expect(document.activeElement?.textContent).toBe(s.addGuide);
  });
});

describe('the column limit', () => {
  function show(table: Table) {
    act(() => root.render(createElement(Host, { start: table, key: 'other' })));
  }

  it('says when a table was found with more columns than it keeps', () => {
    const columns = Array.from({ length: MAX_COLUMNS }, (_, i) => 60 + i * 5);
    show({ ...START, grid: { ...START.grid, left: 50, right: 420, columns }, columnsFound: 62 });
    expect(container.textContent).toContain(s.cutNote(1, 62, MAX_COLUMNS + 1));
  });

  it('refuses a guide past the limit in words, not by merging', () => {
    const columns = Array.from({ length: MAX_COLUMNS }, (_, i) => 60 + i * 5);
    show({ ...START, grid: { ...START.grid, left: 50, right: 420, columns } });
    const add = [...container.querySelectorAll('button')].find((b) => b.textContent === s.addGuide);
    expect(add?.disabled).toBe(true);
    expect(container.textContent).toContain(s.guideLimit(MAX_COLUMNS + 1));
  });
});
