'use client';

import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button, CopyButton, ErrorNotice, IconButton, Notice, Pane, TextInput } from '@/ui';
import {
  checksFor,
  currentValues,
  FIELD_KEYS,
  FIELD_LABELS,
  numberedLines,
  otherOrder,
  parseAmount,
  type Edits,
  type FieldKey,
  type LineItem,
  type ReceiptDraft,
} from './logic';
import { s } from './strings';

export type ReceiptState = {
  id: number;
  file: File;
  status: 'waiting' | 'reading' | 'done' | 'failed' | 'stopped';
  error: unknown;
  text: string;
  confidence: number;
  /** The day and month order chosen for this receipt's date, over the tool's option. */
  order: 'dmy' | 'mdy' | null;
  edits: Edits;
  /** The line items once the person has changed them; until then, those read. */
  items: EditableItem[] | null;
};

export type EditableItem = Omit<LineItem, 'source'> & {
  key: number;
  source: LineItem['source'] | null;
};

const AMOUNT_FIELDS: ReadonlySet<FieldKey> = new Set(['subtotal', 'tax', 'tip', 'total']);

type Props = {
  receipt: ReceiptState;
  index: number;
  draft: ReceiptDraft | null;
  items: EditableItem[];
  onEdit: (key: FieldKey, value: string) => void;
  onOrder: (order: 'dmy' | 'mdy') => void;
  onItems: (items: EditableItem[]) => void;
  onRemove: () => void;
  onRetry: () => void;
};

export function ReceiptCard({
  receipt,
  index,
  draft,
  items,
  onEdit,
  onOrder,
  onItems,
  onRemove,
  onRetry,
}: Props) {
  const name = receipt.file.name;
  return (
    <Pane
      title={s.receiptTitle(index + 1, name)}
      actions={
        <IconButton
          size="sm"
          variant="ghost"
          label={s.removeReceipt(name)}
          icon={<Trash2 aria-hidden="true" />}
          onClick={onRemove}
        />
      }
    >
      {receipt.status === 'waiting' ? <p className="text-sm text-ink-soft">{s.waiting}</p> : null}
      {receipt.status === 'reading' ? (
        <p className="text-sm text-ink-soft">{s.readingNow}</p>
      ) : null}
      {receipt.status === 'failed' || receipt.status === 'stopped' ? (
        <div className="flex flex-col items-start gap-3">
          {receipt.status === 'failed' ? (
            <ErrorNotice error={receipt.error} />
          ) : (
            <Notice tone="neutral">{s.stopped}</Notice>
          )}
          <Button size="sm" icon={<RotateCcw aria-hidden="true" />} onClick={onRetry}>
            {s.readAgain}
          </Button>
        </div>
      ) : null}
      {receipt.status === 'done' && draft ? (
        <Figures
          receipt={receipt}
          draft={draft}
          items={items}
          onEdit={onEdit}
          onOrder={onOrder}
          onItems={onItems}
        />
      ) : null}
    </Pane>
  );
}

function Figures({
  receipt,
  draft,
  items,
  onEdit,
  onOrder,
  onItems,
}: Pick<Props, 'receipt' | 'draft' | 'items' | 'onEdit' | 'onOrder' | 'onItems'> & {
  draft: ReceiptDraft;
}) {
  const confidence = Math.round(receipt.confidence);
  const date = draft.date;
  const other = date ? otherOrder(date.order) : null;
  const nextKey = items.reduce((max, item) => Math.max(max, item.key), -1) + 1;
  const checks = checksFor(draft, currentValues(draft, receipt.edits), items);
  const changeItem = (key: number, change: Partial<EditableItem>) =>
    onItems(items.map((item) => (item.key === key ? { ...item, ...change } : item)));

  return (
    <div className="flex flex-col gap-5">
      {draft.looksLikeReceipt ? (
        <p className="text-sm text-ink-soft">{s.confidence(confidence)}</p>
      ) : (
        <Notice tone="warn" title={s.notAReceiptTitle}>
          {s.notAReceipt}
        </Notice>
      )}
      {draft.looksLikeReceipt && confidence < 60 ? (
        <Notice tone="warn">{s.lowConfidence}</Notice>
      ) : null}

      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {FIELD_KEYS.map((key) => {
          const found = draft.fields[key];
          const edited = receipt.edits[key];
          const value = edited ?? found?.value ?? '';
          const amount = AMOUNT_FIELDS.has(key);
          const invalid = amount && value.trim() !== '' && parseAmount(value) === null;
          return (
            <TextInput
              key={key}
              label={FIELD_LABELS[key]}
              value={value}
              onChange={(next) => onEdit(key, next)}
              mono={amount || key === 'date'}
              inputMode={amount ? 'decimal' : undefined}
              placeholder={key === 'date' ? s.datePlaceholder : undefined}
              error={invalid ? s.notAnAmount : undefined}
              hint={
                edited !== undefined && edited !== (found?.value ?? '')
                  ? found
                    ? s.editedRead(found.value)
                    : s.editedNothingRead
                  : found
                    ? s.fromLines(found.source.lines, found.source.text)
                    : s.notFound
              }
            />
          );
        })}
      </div>

      {date?.ambiguous && other && receipt.edits.date === undefined ? (
        <Notice
          tone="warn"
          title={s.ambiguousDateTitle}
          actions={
            <Button size="sm" onClick={() => onOrder(other)}>
              {other === 'dmy' ? s.readDayFirst : s.readMonthFirst}
            </Button>
          }
        >
          {date.order === 'dmy'
            ? s.readAsDayFirst(date.iso, date.alternative ?? '')
            : s.readAsMonthFirst(date.iso, date.alternative ?? '')}
        </Notice>
      ) : null}

      {draft.taxLines.length > 1 ? (
        <Notice tone="info">{s.taxLines(draft.taxLines.map((line) => line.amount))}</Notice>
      ) : null}

      {checks.map((check) => (
        <Notice key={check.kind} tone={check.ok ? 'ok' : 'warn'}>
          {check.kind === 'totals'
            ? check.ok
              ? s.totalsAddUp(check.total)
              : s.totalsDoNotAddUp(check.expected, check.total)
            : check.ok
              ? s.itemsAddUp(check.sum, check.against === 'subtotal' ? s.subtotal : s.total)
              : s.itemsDoNotAddUp(
                  check.sum,
                  check.against === 'subtotal' ? s.subtotal : s.total,
                  check.value,
                )}
        </Notice>
      ))}

      <section aria-label={s.lineItems} className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-ink">{s.lineItemsCount(items.length)}</h3>
        {items.length === 0 ? <p className="text-sm text-ink-soft">{s.noItems}</p> : null}
        {items.map((item, row) => (
          <div key={item.key} className="flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <TextInput
                className="min-w-0 flex-1"
                label={s.itemDescription(row + 1)}
                hideLabel
                placeholder={s.description}
                value={item.description}
                onChange={(description) => changeItem(item.key, { description })}
              />
              <TextInput
                className="w-14 shrink-0"
                label={s.itemQuantity(row + 1)}
                hideLabel
                mono
                inputMode="numeric"
                placeholder={s.quantityShort}
                value={item.quantity}
                onChange={(quantity) => changeItem(item.key, { quantity })}
              />
              <TextInput
                className="w-24 shrink-0"
                label={s.itemAmount(row + 1)}
                hideLabel
                mono
                inputMode="decimal"
                placeholder={s.amount}
                value={item.amount}
                error={
                  item.amount.trim() !== '' && parseAmount(item.amount) === null
                    ? s.notAnAmountShort
                    : undefined
                }
                onChange={(amount) => changeItem(item.key, { amount })}
              />
              <IconButton
                size="sm"
                variant="ghost"
                label={s.removeItem(row + 1)}
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => onItems(items.filter((other) => other.key !== item.key))}
              />
            </div>
            {item.source ? (
              <p className="truncate text-xs text-ink-faint">
                {s.fromLines(item.source.lines, item.source.text)}
              </p>
            ) : null}
          </div>
        ))}
        <div>
          <Button
            size="sm"
            icon={<Plus aria-hidden="true" />}
            onClick={() =>
              onItems([
                ...items,
                { key: nextKey, description: '', quantity: '', amount: '', source: null },
              ])
            }
          >
            {s.addItem}
          </Button>
        </div>
      </section>

      <details className="rounded-md border border-line">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-ink">
          {s.recognisedText}
        </summary>
        <div className="border-t border-line p-3">
          {receipt.text.trim() ? (
            <>
              <pre
                tabIndex={0}
                className="max-h-80 scrollbar-slim overflow-auto font-mono text-xs whitespace-pre text-ink"
              >
                {numberedLines(receipt.text)}
              </pre>
              <CopyButton
                className="mt-2"
                size="sm"
                text={receipt.text}
                label={s.copyText}
                what={s.recognisedText}
              />
            </>
          ) : (
            <p className="text-sm text-ink-soft">{s.noText}</p>
          )}
        </div>
      </details>
    </div>
  );
}
