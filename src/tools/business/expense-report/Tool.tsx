'use client';

import { Eraser, FileText, Paperclip, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { assertWritable, type LedgerDocument } from '@/engines/ledger-document';
import { isAbortError, ToolError } from '@/lib/errors';
import { downloadBlob } from '@/lib/download';
import { formatBytes } from '@/lib/format';
import { canvasToBlob, readBytes, releaseCanvas, renderScaled } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  Select,
  Spinner,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  CATEGORIES,
  buildReport,
  categoryLabel,
  fileStem,
  fitWithin,
  looksLikePdf,
  receiptKind,
  reportCsv,
  reportDocument,
  reportReadout,
  sampleRows,
  type Category,
  type ExpenseRow,
  type Receipt,
  type Report,
} from './logic';
import { fields } from './options';
import type { PdfWorkerApi } from './pdf.worker';
import { s } from './strings';

/*
 * An editable list of expenses with a receipt on each: no shell holds a
 * variable number of rows, so the tool is composed from the kit. Receipts are
 * prepared once, when they arrive (photos scaled to 2000 px and saved as JPEG,
 * PDFs kept as they are), so building the PDF later only has to lay them out,
 * which happens in a worker.
 */

const worker = createWorkerClient<PdfWorkerApi>(
  () => new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' }),
);

const CATEGORY_OPTIONS = CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }));

let lastId = 0;
const newId = () => String((lastId += 1));

const emptyRow = (): ExpenseRow => ({
  id: newId(),
  date: '',
  category: 'other',
  description: '',
  amount: '',
  receipt: null,
});

async function prepareReceipt(file: File): Promise<Receipt> {
  try {
    if (receiptKind(file.name, file.type) === 'pdf') {
      const bytes = await readBytes(file);
      if (!looksLikePdf(bytes)) throw new ToolError(s.notPdf);
      return { name: file.name, kind: 'pdf', bytes, size: bytes.length };
    }
    const bitmap = await decodeBitmap(file);
    try {
      const { width, height } = fitWithin(bitmap.width, bitmap.height);
      const canvas = renderScaled(bitmap, width, height, { background: '#ffffff' });
      try {
        const bytes = await readBytes(await canvasToBlob(canvas, 'image/jpeg', 0.85));
        return { name: file.name, kind: 'jpeg', bytes, size: bytes.length };
      } finally {
        releaseCanvas(canvas);
      }
    } finally {
      bitmap.close();
    }
  } catch (error) {
    const reason = error instanceof ToolError ? error.message : String(error);
    throw new ToolError(s.receiptFailed(file.name, reason), { cause: error });
  }
}

type Outcome =
  | { ok: true; report: Report; doc: LedgerDocument; pdfProblem: unknown; readout: ReadoutData }
  | { ok: false; error: unknown };

export default function ExpenseReport() {
  // Names and amounts stay out of the address bar.
  const { values, set, patch } = useFieldValues(fields, { persist: 'none' });
  const { checkFile, admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [rows, setRows] = useState<ExpenseRow[]>(() => [emptyRow()]);
  const [problems, setProblems] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<unknown>(null);
  const attachInput = useRef<HTMLInputElement>(null);
  const attachTarget = useRef<string | null>(null);
  const buildJob = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      buildJob.current?.abort();
      buildJob.current = null;
    },
    [],
  );

  const outcome = useMemo((): Outcome | null => {
    try {
      const report = buildReport(values, rows);
      if (report.items.length === 0) return null;
      const doc = reportDocument(report, values);
      let pdfProblem: unknown = null;
      try {
        assertWritable(doc);
      } catch (problem) {
        pdfProblem = problem;
      }
      return { ok: true, report, doc, pdfProblem, readout: reportReadout(report, values) };
    } catch (error) {
      return { ok: false, error };
    }
  }, [values, rows]);
  const ready = outcome?.ok ? outcome : null;

  const held = () => {
    const receipts = rows.flatMap((row) => (row.receipt ? [row.receipt] : []));
    return { count: receipts.length, bytes: receipts.reduce((sum, item) => sum + item.size, 0) };
  };

  function update(id: string, change: Partial<ExpenseRow>) {
    setBuildError(null);
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  }

  async function prepareAll(files: File[]): Promise<{ id: string; receipt: Receipt }[]> {
    setPreparing((count) => count + files.length);
    const done: { id: string; receipt: Receipt }[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try {
        done.push({ id: newId(), receipt: await prepareReceipt(file) });
      } catch (error) {
        failed.push(error instanceof Error ? error.message : String(error));
      } finally {
        setPreparing((count) => count - 1);
      }
    }
    setProblems((current) => [...current, ...failed]);
    return done;
  }

  async function addReceipts(files: File[]) {
    const intake = admit(files, held());
    setProblems(intake.refused);
    const prepared = await prepareAll(intake.accepted);
    if (prepared.length === 0) return;
    setRows((current) => [
      ...current.filter((row) => row.date || row.description || row.amount || row.receipt),
      ...prepared.map(({ id, receipt }) => ({
        ...emptyRow(),
        id,
        description: receipt.name.replace(/\.[^.]+$/, ''),
        receipt,
      })),
    ]);
  }

  async function attachTo(id: string, file: File) {
    const refused = checkFile(file);
    const intake = admit([file], held());
    if (refused || intake.accepted.length === 0) {
      setProblems(refused ? [refused.message] : intake.refused);
      return;
    }
    setProblems([]);
    const [prepared] = await prepareAll([file]);
    if (prepared) update(id, { receipt: prepared.receipt });
  }

  async function downloadPdf() {
    if (!ready) return;
    buildJob.current?.abort();
    const controller = new AbortController();
    buildJob.current = controller;
    const { signal } = controller;
    setBuilding(true);
    setBuildError(null);
    try {
      const { doc, report } = ready;
      const bytes = await worker.run((api) => api.build(doc), signal);
      if (buildJob.current !== controller || signal.aborted) return;
      downloadBlob(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        `${fileStem(report)}.pdf`,
      );
    } catch (error) {
      if (buildJob.current !== controller || signal.aborted || isAbortError(error)) return;
      setBuildError(error);
    } finally {
      if (buildJob.current === controller) {
        buildJob.current = null;
        setBuilding(false);
      }
    }
  }

  function loadSample() {
    patch({
      employee: s.sampleEmployee,
      team: s.sampleTeam,
      purpose: s.samplePurpose,
      notes: s.sampleNotes,
    });
    setRows(sampleRows(s.sampleRows, () => newId()));
    setProblems([]);
  }

  const accept = runtime?.files?.accept;

  return (
    <ToolLayout>
      <Pane title={s.details}>
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Pane>

      <Pane
        title={s.expenses}
        actions={
          <div className="flex items-center gap-0.5">
            <IconButton
              label={s.loadSample}
              icon={<Sparkles aria-hidden="true" />}
              onClick={loadSample}
            />
            <IconButton
              label={s.clearAll}
              icon={<Eraser aria-hidden="true" />}
              onClick={() => {
                setRows([emptyRow()]);
                setProblems([]);
                setBuildError(null);
              }}
            />
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Dropzone
            compact
            multiple
            accept={accept}
            title={s.addReceipts}
            hint={s.addReceiptsHint}
            onFiles={(files) => void addReceipts(files)}
          />
          {preparing > 0 ? <ProgressBar value={null} label={s.reading(preparing)} /> : null}
          {problems.map((problem) => (
            <Notice key={problem} tone="warn" role="alert">
              {problem}
            </Notice>
          ))}

          <ol className="flex flex-col gap-3">
            {rows.map((row, index) => (
              <li key={row.id} className="rounded-md border border-line p-3">
                <fieldset className="min-w-0">
                  <legend className="mb-2 text-sm font-semibold text-ink">
                    {s.expenseNumber(index + 1)}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[10rem_minmax(0,13rem)_minmax(0,1fr)_8rem]">
                    <TextInput
                      label={s.date}
                      type="date"
                      value={row.date}
                      onChange={(date) => update(row.id, { date })}
                    />
                    <Select<Category>
                      label={s.category}
                      value={row.category}
                      options={CATEGORY_OPTIONS}
                      onChange={(category) => update(row.id, { category })}
                    />
                    <TextInput
                      label={s.description}
                      value={row.description}
                      onChange={(description) => update(row.id, { description })}
                    />
                    <TextInput
                      label={s.amount}
                      inputMode="decimal"
                      value={row.amount}
                      suffix={values.currency}
                      onChange={(amount) => update(row.id, { amount })}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {row.receipt ? (
                      <>
                        <Paperclip aria-hidden="true" className="size-4 text-ink-soft" />
                        <span className="min-w-0 text-sm break-all text-ink-soft">
                          {s.receiptReady(row.receipt.name, formatBytes(row.receipt.size))}
                        </span>
                        <IconButton
                          size="sm"
                          label={s.removeReceipt(row.receipt.name)}
                          icon={<X aria-hidden="true" />}
                          onClick={() => update(row.id, { receipt: null })}
                        />
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Paperclip aria-hidden="true" />}
                      onClick={() => {
                        attachTarget.current = row.id;
                        attachInput.current?.click();
                      }}
                    >
                      {row.receipt ? s.replace : s.attach}
                    </Button>
                    <IconButton
                      size="sm"
                      className="ml-auto"
                      label={s.removeExpense(index + 1)}
                      icon={<Trash2 aria-hidden="true" />}
                      onClick={() =>
                        setRows((current) =>
                          current.length > 1
                            ? current.filter((item) => item.id !== row.id)
                            : [emptyRow()],
                        )
                      }
                    />
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          <input
            ref={attachInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            accept={accept?.join(',')}
            onChange={(event) => {
              const file = event.target.files?.[0];
              const id = attachTarget.current;
              event.target.value = '';
              if (file && id) void attachTo(id, file);
            }}
          />
          <div>
            <Button
              icon={<Plus aria-hidden="true" />}
              onClick={() => setRows((current) => [...current, emptyRow()])}
            >
              {s.addExpense}
            </Button>
          </div>
        </div>
      </Pane>

      <Pane
        title={s.summary}
        actions={
          ready ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={building ? <Spinner /> : <FileText aria-hidden="true" />}
                disabled={building || Boolean(ready.pdfProblem)}
                onClick={downloadPdf}
              >
                {building ? s.building : s.downloadPdf}
              </Button>
              <DownloadButton
                label={s.downloadCsv}
                filename={`${fileStem(ready.report)}.csv`}
                type="text/csv"
                content={() => reportCsv(ready.report, values)}
              />
            </div>
          ) : null
        }
      >
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : ready ? (
          <div className="flex flex-col gap-3">
            {ready.pdfProblem ? <ErrorNotice error={ready.pdfProblem} /> : null}
            {buildError ? <ErrorNotice error={buildError} /> : null}
            <Readout data={ready.readout} />
          </div>
        ) : (
          <EmptyState icon={<FileText aria-hidden="true" />} title={s.noExpenses}>
            {s.noExpensesHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
