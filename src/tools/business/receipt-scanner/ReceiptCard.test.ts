// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { parseReceipt, type Edits } from './logic';
import { ReceiptCard, type EditableItem, type ReceiptState } from './ReceiptCard';
import { s } from './strings';

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const TEXT = 'SHOP\nTea 2.00\nCake 3.00\nSUBTOTAL 5.00\nTAX 0.40\nTOTAL 5.90';

function show(edits: Edits, items: EditableItem[] | null = null) {
  const draft = parseReceipt(TEXT, { dateOrder: 'auto' });
  const receipt: ReceiptState = {
    id: 1,
    file: new File(['x'], 'r.png', { type: 'image/png' }),
    status: 'done',
    error: null,
    text: TEXT,
    confidence: 90,
    order: null,
    edits,
    items,
  };
  const shown = items ?? draft.items.map((item, key) => ({ ...item, key }));
  act(() =>
    root.render(
      createElement(ReceiptCard, {
        receipt,
        index: 0,
        draft,
        items: shown,
        onEdit: () => undefined,
        onOrder: () => undefined,
        onItems: () => undefined,
        onRemove: () => undefined,
        onRetry: () => undefined,
      }),
    ),
  );
  return container.textContent ?? '';
}

it('checks the figures as read', () => {
  expect(show({})).toContain(s.totalsDoNotAddUp('5.40', '5.90'));
});

it('checks the figures again once the person corrects one', () => {
  const text = show({ total: '5.40' });
  expect(text).toContain(s.totalsAddUp('5.40'));
  expect(text).not.toContain(s.totalsDoNotAddUp('5.40', '5.90'));
});

it('checks corrected line items against the subtotal', () => {
  const items: EditableItem[] = [
    { key: 0, description: 'Tea', quantity: '', amount: '2.00', source: null },
    { key: 1, description: 'Cake', quantity: '', amount: '3.50', source: null },
  ];
  expect(show({}, items)).toContain(s.itemsDoNotAddUp('5.50', s.subtotal, '5.00'));
});
