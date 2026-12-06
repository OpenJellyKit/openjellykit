'use client';

import { FileDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { planPages, type PageEntry } from '@/engines/pdf-pages';
import { zipFiles } from '@/lib/download';
import { isAbortError } from '@/lib/errors';
import { DownloadButton } from '../actions';
import { Button } from '../Button';
import { ErrorNotice, Notice } from '../feedback';
import { ProgressBar } from '../ProgressBar';
import type { PageDesk } from './desk';
import { s } from '@/strings/ui/pdf-pages';

/** What a tool wants written: one PDF per entry, zipped together when there are several. */
export type OutputPlan = {
  files: readonly { name: string; pages: readonly PageEntry[] }[];
  /** The name of the ZIP that several files are packed into. */
  zipName?: string;
};

export type PageOutputProps = {
  desk: PageDesk;
  /** The button: "Make PDF". */
  label: string;
  /**
   * Called when the button is pressed. Returns what to write, or throws a
   * ToolError saying why there is nothing to write ("Every page is deleted").
   */
  plan: () => OutputPlan;
  /** One line beside the button about what will be written. */
  note?: string;
};

type Result = {
  name: string;
  blob: Blob;
  summary: string;
  /** The pages the file was made from: when they change, the file is out of date. */
  from: readonly PageEntry[];
};

type Run =
  | { status: 'idle' }
  | { status: 'working'; label: string; fraction: number | null }
  | { status: 'failed'; error: unknown }
  | { status: 'done'; result: Result };

/**
 * The way out of a page desk: a button that writes the PDF in a worker, with
 * progress and a way to stop, then offers the file. The file is offered only
 * while it matches the grid: change a page and it has to be made again, so
 * nobody downloads yesterday's order.
 */
export function PageOutput({ desk, label, plan, note }: PageOutputProps) {
  const [run, setRun] = useState<Run>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const blocked = desk.blockedBy.length > 0;
  const opening = desk.intake.some((item) => item.status === 'opening');
  const working = run.status === 'working';
  const fresh = run.status === 'done' && run.result.from === desk.list.pages ? run.result : null;

  async function make() {
    let planned: OutputPlan;
    try {
      planned = plan();
    } catch (error) {
      setRun({ status: 'failed', error });
      return;
    }
    const from = desk.list.pages;
    const abort = new AbortController();
    controller.current = abort;
    const total = planned.files.length;
    setRun({ status: 'working', label: s.readingFiles, fraction: null });
    try {
      const blobs = await desk.write(
        planned.files.map((file) => planPages(file.pages)),
        {
          signal: abort.signal,
          onProgress: (done) =>
            setRun({
              status: 'working',
              label: total > 1 ? s.writingPart(Math.min(done + 1, total), total) : s.writing,
              fraction: total > 1 ? done / total : null,
            }),
        },
      );
      const outputs = planned.files.map((file, index) => ({
        name: file.name,
        blob: blobs[index] ?? new Blob(),
      }));
      const [only] = outputs;
      let result: Result;
      if (outputs.length === 1 && only) {
        result = {
          name: only.name,
          blob: only.blob,
          summary: s.resultSummary(planned.files[0]?.pages.length ?? 0, only.blob.size),
          from,
        };
      } else {
        setRun({ status: 'working', label: s.zipping, fraction: null });
        const zip = await zipFiles(outputs, { signal: abort.signal });
        result = {
          name: planned.zipName ?? 'pages.zip',
          blob: zip,
          summary: s.resultParts(outputs.length, zip.size),
          from,
        };
      }
      setRun({ status: 'done', result });
    } catch (error) {
      setRun(isAbortError(error) ? { status: 'idle' } : { status: 'failed', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  return (
    <div className="flex flex-col gap-3" data-page-output>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant="primary"
          size="lg"
          icon={<FileDown aria-hidden="true" />}
          disabled={working || blocked || opening}
          onClick={() => void make()}
        >
          {label}
        </Button>
        {working ? (
          <Button onClick={() => controller.current?.abort()} className="pointer-coarse:h-11">
            {s.cancel}
          </Button>
        ) : null}
        {blocked ? (
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">{s.cannotSaveProtected}</span>{' '}
            {s.cannotSaveProtectedDetail}
          </p>
        ) : note && !working ? (
          <p className="text-sm text-ink-soft">{note}</p>
        ) : null}
      </div>
      {working ? (
        <div role="status" className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {run.label}
          <ProgressBar value={run.fraction} label={run.label} />
        </div>
      ) : null}
      {run.status === 'failed' ? <ErrorNotice error={run.error} /> : null}
      {/* Pages changed while the file was written, or after: say why it is not offered. */}
      {run.status === 'done' && !fresh ? <Notice role="status">{s.resultStale}</Notice> : null}
      {fresh ? (
        <Notice
          tone="ok"
          role="status"
          title={fresh.name}
          actions={
            <DownloadButton
              filename={fresh.name}
              content={fresh.blob}
              label={s.download(fresh.name)}
              variant="primary"
              size="md"
              className="pointer-coarse:h-11"
            />
          }
        >
          {fresh.summary}
        </Notice>
      ) : null}
    </div>
  );
}
