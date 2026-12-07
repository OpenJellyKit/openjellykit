'use client';

import { Eraser, FileText, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { assertWritable, type LedgerDocument } from '@/engines/ledger-document';
import type { Readout as ReadoutData } from '@/lib/readout';
import { isAbortError, type ToolError } from '@/lib/errors';
import { downloadBlob } from '@/lib/download';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  Readout,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
} from '@/ui';
import {
  buildInvoice,
  fileStem,
  invoiceCsv,
  invoiceDocument,
  invoiceReadout,
  type Invoice,
} from './logic';
import { fields } from './options';
import type { PdfWorkerApi } from './pdf.worker';
import { s } from './strings';

/*
 * A form, a free-text timesheet and a live invoice preview with two exports:
 * no shell has that shape, so the tool is composed from the kit. The invoice
 * is worked out on every change (it is a few milliseconds even at the entry
 * limit); the PDF is built in a worker because pdf-lib blocks while it writes.
 */

const worker = createWorkerClient<PdfWorkerApi>(
  () => new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' }),
);

type Outcome =
  | {
      ok: true;
      invoice: Invoice;
      doc: LedgerDocument;
      pdfProblem: unknown;
      readout: ReadoutData;
    }
  | { ok: false; error: unknown };

export default function TimesheetToInvoice() {
  // Names, addresses and bank details stay out of the address bar.
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const { checkText } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<unknown>(null);
  const buildJob = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      buildJob.current?.abort();
      buildJob.current = null;
    },
    [],
  );

  const result = useMemo((): Outcome | null => {
    if (text.trim() === '') return null;
    try {
      const invoice = buildInvoice(values, text, new Date());
      if (invoice.lines.length === 0) return null;
      const doc = invoiceDocument(invoice, values);
      let pdfProblem: unknown = null;
      try {
        assertWritable(doc);
      } catch (problem) {
        pdfProblem = problem;
      }
      return { ok: true, invoice, doc, pdfProblem, readout: invoiceReadout(invoice, values) };
    } catch (error) {
      return { ok: false, error };
    }
  }, [values, text]);
  const ready = result?.ok ? result : null;

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    setBuildError(null);
    if (!tooLarge) setText(next);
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
      const { doc, invoice } = ready;
      const bytes = await worker.run((api) => api.build(doc), signal);
      if (buildJob.current !== controller || signal.aborted) return;
      downloadBlob(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        `${fileStem(invoice, values)}.pdf`,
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

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Pane title={s.details}>
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.timesheet}
            flush
            actions={
              <div className="flex items-center gap-0.5">
                <IconButton
                  label={s.loadSample}
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => take(s.sampleEntries)}
                />
                <IconButton
                  label={s.clear}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={text === ''}
                  onClick={() => take('')}
                />
              </div>
            }
            footer={s.entriesHint}
          >
            <TextArea
              label={s.entriesLabel}
              hideLabel
              bare
              mono
              value={text}
              onChange={take}
              placeholder={s.entriesPlaceholder}
              className="h-56"
            />
          </Pane>

          {refusal ? <ErrorNotice error={refusal} /> : null}

          <Pane
            title={s.invoice}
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
                    filename={`${fileStem(ready.invoice, values)}.csv`}
                    type="text/csv"
                    content={() => invoiceCsv(ready.invoice, values)}
                  />
                </div>
              ) : null
            }
          >
            {result && !result.ok ? (
              <ErrorNotice error={result.error} />
            ) : ready ? (
              <div className="flex flex-col gap-3">
                {ready.pdfProblem ? <ErrorNotice error={ready.pdfProblem} /> : null}
                {buildError ? <ErrorNotice error={buildError} /> : null}
                <Readout data={ready.readout} />
              </div>
            ) : (
              <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyTitle}>
                {s.emptyHint}
              </EmptyState>
            )}
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
