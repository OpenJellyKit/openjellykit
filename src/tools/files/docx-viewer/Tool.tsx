'use client';

import { FileText, Printer, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ReadoutStatus,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { docxReadout, sniff, type UnpackedDocx } from './logic';
import { fields, type Options } from './options';
import { printCss, printOnly } from './print';
import { renderDocx, type RenderReport } from './render';
import { s } from './strings';
import type { UnpackWorkerApi } from './unpack.worker';

const worker = createWorkerClient<UnpackWorkerApi>(
  () => new Worker(new URL('./unpack.worker.ts', import.meta.url), { type: 'module' }),
);

/** Also offered, so that an old .doc reaches the tool and is refused in words. */
const EXTRA_ACCEPT = ['.docm', '.dotx', '.dotm', '.doc'];

type Opened = { name: string; size: number; unpacked: UnpackedDocx };
type Work = { label: string; fraction: number | null };
type Shown = { report: RenderReport; nodes: Node[]; page?: { width: string; height: string } };

export default function DocxViewer() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [stopped, setStopped] = useState(false);
  const [fitZoom, setFitZoom] = useState(1);
  const controller = useRef<AbortController | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const naturalWidth = useRef(0);

  const begin = useCallback(() => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setFailure(null);
    setStopped(false);
    return next.signal;
  }, []);

  function fail(error: unknown, signal: AbortSignal) {
    if (signal !== controller.current?.signal) return;
    setWork(null);
    if (isAbortError(error) || signal.aborted) {
      setStopped(true);
      setOpened(null);
      setShown(null);
    } else {
      setFailure(error);
    }
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const signal = begin();
    setShown(null);
    setOpened(null);
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setFailure(tooLarge);
      return;
    }
    try {
      setWork({ label: s.checking, fraction: null });
      const bytes = await readBytes(file);
      sniff(bytes, file.name);
      setWork({ label: s.unpacking, fraction: 0 });
      const unpacked = await worker.run(
        (api) =>
          api.unpack(
            transfer(bytes, [bytes.buffer]),
            file.name,
            workerCallback((fraction: number) => {
              if (!signal.aborted) setWork({ label: s.unpacking, fraction });
            }),
          ),
        signal,
      );
      if (signal.aborted) return;
      setOpened({ name: file.name, size: file.size, unpacked });
    } catch (error) {
      fail(error, signal);
    }
  }

  const { pageBreaks, headersFooters, notes } = values;
  // Lays the document out again whenever it, or an option that changes the layout, changes.
  useEffect(() => {
    if (!opened) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    const signal = next.signal;
    const layout: Options = { pageBreaks, headersFooters, notes, zoom: 'fit' };
    renderDocx(opened.unpacked.bytes, layout, {
      signal,
      progress: (label) => setWork({ label, fraction: null }),
      labels: { reading: s.reading, layingOut: s.layingOut, failed: s.renderFailed(opened.name) },
    })
      .then(({ nodes, report }) => {
        if (signal.aborted) return;
        const first = nodes
          .flatMap((node) =>
            node instanceof HTMLElement ? [...node.querySelectorAll('section.docx')] : [],
          )
          .at(0) as HTMLElement | undefined;
        setFailure(null);
        setStopped(false);
        setShown({
          nodes,
          report,
          page: first
            ? { width: first.style.width, height: first.style.minHeight || first.style.height }
            : undefined,
        });
        setWork(null);
      })
      .catch((error: unknown) => fail(error, signal));
  }, [opened, pageBreaks, headersFooters, notes]);

  // Puts the laid-out pages in the page, measures them for "fit width", and keeps print to them.
  useLayoutEffect(() => {
    const host = pages.current;
    const view = viewport.current;
    if (!host || !view || !shown) return;
    host.style.setProperty('zoom', '1');
    host.replaceChildren(...shown.nodes);
    naturalWidth.current = host.scrollWidth;
    host.style.removeProperty('zoom');
    const measure = () => {
      const available = view.clientWidth;
      if (naturalWidth.current > 0 && available > 0) {
        setFitZoom(Math.min(1, available / naturalWidth.current));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    const undoPrint = printOnly(view);
    return () => {
      observer.disconnect();
      undoPrint();
      host.replaceChildren();
    };
  }, [shown]);

  useEffect(() => () => controller.current?.abort(), []);

  function cancel() {
    controller.current?.abort();
  }

  function close() {
    controller.current?.abort();
    controller.current = null;
    setOpened(null);
    setShown(null);
    setWork(null);
    setFailure(null);
    setStopped(false);
  }

  const zoom = values.zoom === 'fit' ? fitZoom : Number(values.zoom) / 100;
  const readout: ReadoutData | null =
    shown && opened
      ? docxReadout({
          ...shown.report,
          name: opened.name,
          size: opened.size,
          pictures: opened.unpacked.pictures,
        })
      : null;
  const accept = [...(runtime?.files?.accept ?? []), ...EXTRA_ACCEPT];

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            icon={<Printer aria-hidden="true" />}
            disabled={!shown || work !== null}
            onClick={() => window.print()}
          >
            {s.print}
          </Button>
          <Button icon={<X aria-hidden="true" />} disabled={!opened && !work} onClick={close}>
            {s.close}
          </Button>
        </div>
      </Card>

      <Dropzone
        compact={Boolean(opened)}
        multiple={false}
        accept={accept}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
      />

      <Pane title={s.document}>
        <ReadoutStatus summary={work ? undefined : readout?.summary} fallback={work?.label} />
        {work ? (
          <div className="mb-4 flex flex-col gap-2">
            <p className="text-sm text-ink-soft">{work.label}</p>
            <ProgressBar value={work.fraction} label={work.label} />
            <div>
              <Button size="sm" onClick={cancel}>
                {s.cancel}
              </Button>
            </div>
          </div>
        ) : null}
        {failure ? <ErrorNotice error={failure} /> : null}
        {stopped ? <Notice tone="neutral">{s.cancelled}</Notice> : null}
        {!shown && !work && !failure && !stopped ? (
          <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        ) : null}
        <div
          ref={viewport}
          data-docx-view=""
          role="region"
          aria-label={opened ? s.documentLabel(opened.name) : s.document}
          tabIndex={shown ? 0 : -1}
          hidden={!shown}
          // Paint containment keeps a shape the document fixes over the window inside this box.
          className="max-h-[80vh] overflow-auto rounded-md border border-line [contain:paint]"
        >
          <div ref={pages} data-docx-view="" style={{ zoom }} />
        </div>
        {shown ? <style>{printCss(shown.page?.width, shown.page?.height)}</style> : null}
      </Pane>

      {readout ? (
        <Pane title={s.details}>
          <Readout data={{ ...readout, summary: undefined }} />
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
