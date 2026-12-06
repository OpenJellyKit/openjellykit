'use client';

import { Receipt as ReceiptIcon, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ReadoutStatus,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { currentValues, parseReceipt, type Edits, type FieldKey, type ReceiptDraft } from './logic';
import { readReceipt } from './ocr';
import { fields } from './options';
import { ReceiptCard, type EditableItem, type ReceiptState } from './ReceiptCard';
import { s } from './strings';

let nextId = 1;

export default function ReceiptScanner() {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [receipts, setReceipts] = useState<ReceiptState[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ fraction: number | null; label: string } | null>(null);
  const running = useRef<{ id: number; controller: AbortController } | null>(null);

  const update = (id: number, change: Partial<ReceiptState>) =>
    setReceipts((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)));

  // One receipt at a time: the engine reads one picture at once, and a phone
  // has memory for one photo in flight. The queue lives outside React's state
  // so that starting the next read is a step of the work, not an effect.
  const queue = useRef<{ id: number; file: File }[]>([]);

  function pump() {
    if (running.current) return;
    const next = queue.current.shift();
    if (!next) return;
    const controller = new AbortController();
    running.current = { id: next.id, controller };
    update(next.id, { status: 'reading' });
    setProgress({ fraction: null, label: s.preparingPhoto });
    readReceipt(next.file, controller.signal, (fraction, label) => setProgress({ fraction, label }))
      .then(
        ({ text, confidence }) => update(next.id, { status: 'done', text, confidence }),
        (error: unknown) =>
          update(
            next.id,
            isAbortError(error) || controller.signal.aborted
              ? { status: 'stopped' }
              : { status: 'failed', error },
          ),
      )
      .finally(() => {
        running.current = null;
        setProgress(null);
        pump();
      });
  }

  function enqueue(items: { id: number; file: File }[]) {
    queue.current.push(...items);
    pump();
  }

  // Stop the engine if the page goes away mid-read.
  useEffect(
    () => () => {
      queue.current = [];
      running.current?.controller.abort();
    },
    [],
  );

  const drafts = useMemo(() => {
    const map = new Map<number, ReceiptDraft>();
    for (const r of receipts) {
      if (r.status === 'done') {
        map.set(r.id, parseReceipt(r.text, { dateOrder: r.order ?? values.dateOrder }));
      }
    }
    return map;
  }, [receipts, values.dateOrder]);

  function addFiles(files: File[]) {
    const held = receipts.reduce((sum, r) => sum + r.file.size, 0);
    const intake = admit(files, { count: receipts.length, bytes: held });
    setNotices([...intake.refused, ...intake.warnings]);
    if (intake.accepted.length === 0) return;
    const added = intake.accepted.map((file): ReceiptState => ({
      id: nextId++,
      file,
      status: 'waiting',
      error: null,
      text: '',
      confidence: 0,
      order: null,
      edits: {},
      items: null,
    }));
    setReceipts((all) => [...all, ...added]);
    enqueue(added.map(({ id, file }) => ({ id, file })));
  }

  function stopAll() {
    queue.current = [];
    setReceipts((all) =>
      all.map((r) => (r.status === 'waiting' ? { ...r, status: 'stopped' } : r)),
    );
    running.current?.controller.abort();
  }

  function remove(id: number) {
    queue.current = queue.current.filter((entry) => entry.id !== id);
    if (running.current?.id === id) running.current.controller.abort();
    setReceipts((all) => all.filter((r) => r.id !== id));
  }

  function clear() {
    queue.current = [];
    setReceipts([]);
    setNotices([]);
    running.current?.controller.abort();
  }

  // Numbered as their cards are, so that each row can be found on the page.
  const read = receipts
    .map((r, index) => ({ ...r, number: index + 1 }))
    .filter((r) => r.status === 'done');
  const waiting = receipts.filter((r) => r.status === 'waiting').length;
  const current = receipts.find((r) => r.status === 'reading');
  const position = current ? receipts.filter((r) => r.status !== 'waiting').length : 0;

  const rows = read.map((r) => ({
    receipt: r.number,
    file: r.file.name,
    values: currentValues(drafts.get(r.id) ?? null, r.edits),
  }));
  const itemRows = read.flatMap((r) =>
    itemsOf(r, drafts.get(r.id) ?? null).map((item) => ({
      receipt: r.number,
      file: r.file.name,
      description: item.description,
      quantity: item.quantity,
      amount: item.amount,
    })),
  );

  const summary =
    receipts.length === 0
      ? undefined
      : current
        ? undefined
        : { tone: 'info' as const, text: s.readSummary(read.length, receipts.length) };

  return (
    <ToolLayout>
      <Notice tone="info" title={s.beforeYouStartTitle}>
        {s.beforeYouStart}
      </Notice>
      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple
        onFiles={addFiles}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={receipts.length > 0}
      />
      {notices.map((notice) => (
        <Notice key={notice} tone="warn" role="status">
          {notice}
        </Notice>
      ))}
      <ReadoutStatus summary={summary} />
      {current ? (
        <Card className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="mb-2 truncate text-sm text-ink-soft">
              {s.readingFile(position, receipts.length, current.file.name)}
            </p>
            <ProgressBar
              value={progress?.fraction ?? null}
              label={progress?.label ?? s.preparingPhoto}
            />
            <p className="mt-1 text-xs text-ink-faint">{progress?.label ?? s.preparingPhoto}</p>
          </div>
          <Button icon={<X aria-hidden="true" />} onClick={stopAll}>
            {waiting > 0 ? s.stopAll : s.stop}
          </Button>
        </Card>
      ) : null}
      {receipts.length === 0 ? (
        <Pane title={s.receipts}>
          <EmptyState icon={<ReceiptIcon aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyHint}
          </EmptyState>
        </Pane>
      ) : (
        <>
          {receipts.map((r, index) => (
            <ReceiptCard
              key={r.id}
              receipt={r}
              index={index}
              draft={drafts.get(r.id) ?? null}
              items={itemsOf(r, drafts.get(r.id) ?? null)}
              onEdit={(key: FieldKey, value: string) =>
                update(r.id, { edits: { ...r.edits, [key]: value } as Edits })
              }
              onOrder={(order) => {
                // The other reading replaces the date, including one typed over it.
                const edits = { ...r.edits };
                delete edits.date;
                update(r.id, { order, edits });
              }}
              onItems={(items) => update(r.id, { items })}
              onRemove={() => remove(r.id)}
              onRetry={() => {
                update(r.id, { status: 'waiting', error: null });
                enqueue([{ id: r.id, file: r.file }]);
              }}
            />
          ))}
          <Pane
            title={s.export}
            actions={
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 aria-hidden="true" />}
                onClick={clear}
              >
                {s.clearAll}
              </Button>
            }
          >
            <p className="mb-3 text-sm text-ink-soft">{s.exportHint}</p>
            <div className="flex flex-wrap gap-2">
              <DownloadButton
                variant="primary"
                filename="receipts.csv"
                type="text/csv"
                label={s.downloadReceipts(rows.length)}
                disabled={rows.length === 0}
                content={async () => (await import('./csv')).receiptsCsv(rows)}
              />
              <DownloadButton
                filename="receipt-items.csv"
                type="text/csv"
                label={s.downloadItems(itemRows.length)}
                disabled={itemRows.length === 0}
                content={async () => (await import('./csv')).itemsCsv(itemRows)}
              />
            </div>
          </Pane>
        </>
      )}
    </ToolLayout>
  );
}

function itemsOf(receipt: ReceiptState, draft: ReceiptDraft | null): EditableItem[] {
  if (receipt.items) return receipt.items;
  return (draft?.items ?? []).map((item, index) => ({ ...item, key: index }));
}
