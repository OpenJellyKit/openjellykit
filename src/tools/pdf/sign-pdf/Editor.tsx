'use client';

import { PenLine, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { clampMark, markToBox, type Mark, type Point } from '@/engines/page-marks';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob, canvasToBlob } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  Dropzone,
  ErrorNotice,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  ProgressBar,
  Select,
  Toggle,
  useFieldValues,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import {
  drawPage,
  PageNav,
  PasswordPrompt,
  PdfStage,
  releaseCanvas,
  usePdfFile,
  type OpenedPdf,
  type ShownSize,
  type StageMark,
} from '@/ui/pdf-stage';
import { dateFont, textPicture, type Picture } from './draw';
import {
  dateMark,
  formatDate,
  INKS,
  MOST_PLACEMENTS,
  signatureMark,
  signedName,
  summarize,
  type Placement,
} from './logic';
import { fields } from './options';
import type { SignWorkerApi } from './sign.worker';
import { SignaturePanel, type SignatureHandle } from './Signature';
import { s } from './strings';

/*
 * The signing desk: the signature on the left, the document on the right. A
 * signature is placed as a picture on a page, moved and resized there, and
 * written into the PDF by pdf-lib in a worker, so the page never freezes and
 * the text of the document stays text.
 */

const worker = createWorkerClient<SignWorkerApi>(
  () => new Worker(new URL('./sign.worker.ts', import.meta.url), { type: 'module' }),
);

/** The resolution a protected file's pages are drawn at when they must be saved as pictures. */
const FLATTEN_DPI = 200;
const FLATTEN_QUALITY = 0.9;

/** A picture in use on the document, with the address the preview shows it from. */
type Asset = { picture: Picture; url: string };
type Progress = { fraction: number | null; label: string };
type Saved = {
  name: string;
  blob: Blob;
  signatures: number;
  pages: number;
  flattened: boolean;
  reduced: { count: number; dpi: number } | null;
  hadDigitalSignature: boolean;
};

const dateOptions = fields.dateFormat.options as readonly {
  value: (typeof fields.dateFormat.options)[number]['value'];
  label: string;
}[];

export default function SignEditor({
  file,
  refusal,
  warning,
  onChooseFiles,
}: {
  file: File;
  refusal: unknown;
  warning: string | null;
  onChooseFiles: (files: File[]) => void;
}) {
  const runtime = useToolRuntime();
  const { values, set } = useFieldValues(fields);
  const { state, unlock } = usePdfFile(file);
  const [page, setPage] = useState(1);
  // The size of the page on show, with the page it belongs to: pages differ in size, and a
  // signature placed in the moment after a page change must not take the last page's shape.
  const [measured, setMeasured] = useState<{ page: number; size: ShownSize } | null>(null);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const panel = useRef<SignatureHandle>(null);
  const assets = useRef<(Asset | null)[]>([]);
  const minted = useRef(0);
  const job = useRef<AbortController | null>(null);
  const placing = useRef(false);
  const session = useRef(0);

  // A new PDF starts a new desk: nothing placed on the last one belongs on this one.
  const [shownFile, setShownFile] = useState(file);
  if (shownFile !== file) {
    setShownFile(file);
    setPage(1);
    setMeasured(null);
    setPlacements([]);
    setSelected(null);
    setProblem(null);
    setProgress(null);
    setSaved(null);
  }

  // The pictures' addresses belong to one document: they are given back when it goes.
  useEffect(() => {
    const currentSession = (session.current += 1);
    return () => {
      if (session.current === currentSession) session.current += 1;
      job.current?.abort();
      job.current = null;
      worker.terminate();
      for (const asset of assets.current) {
        if (asset) URL.revokeObjectURL(asset.url);
      }
      assets.current = [];
    };
  }, [file]);

  const opened: OpenedPdf | null = state.status === 'ready' ? state : null;
  const pageCount = opened?.pageCount ?? 1;
  const current = Math.min(page, pageCount);
  const shown = measured?.page === current ? measured.size : null;
  const running = progress !== null;
  const flattening = opened !== null && opened.protection !== 'none';

  const numbered = useMemo(() => {
    const count = { signature: 0, date: 0 };
    return placements.map((item) => {
      count[item.kind] += 1;
      const label =
        item.kind === 'signature' ? s.signatureLabel(count.signature) : s.dateLabel(count.date);
      return { item, label };
    });
  }, [placements]);

  const marks: StageMark[] = numbered
    .filter(({ item }) => item.page === current)
    .map(({ item, label }) => ({ id: item.id, mark: item.mark, label, ratio: item.ratio }));
  const totals = summarize(placements);

  function edited() {
    setSaved(null);
    setProblem(null);
  }

  function assetIndex(picture: Picture): number {
    const known = assets.current.findIndex((asset) => asset?.picture === picture);
    if (known >= 0) return known;
    const asset: Asset = {
      picture,
      url: URL.createObjectURL(bytesToBlob(picture.png, 'image/png')),
    };
    const free = assets.current.indexOf(null);
    if (free >= 0) {
      assets.current[free] = asset;
      return free;
    }
    assets.current.push(asset);
    return assets.current.length - 1;
  }

  async function place(at?: Point) {
    if (!opened || !shown || running || placing.current) return;
    placing.current = true;
    const started = session.current;
    try {
      const adding = values.addDate ? 2 : 1;
      if (placements.length + adding > MOST_PLACEMENTS) {
        throw new ToolError(s.tooManyPlacements(MOST_PLACEMENTS));
      }
      const picture = await panel.current?.make();
      if (!picture || session.current !== started) return;
      let stamp: Picture | null = null;
      if (values.addDate) {
        // The date takes the ink of a drawn or typed signature; under an uploaded one it is black.
        const ink = values.mode === 'upload' ? INKS.black : INKS[values.ink];
        stamp = await textPicture(formatDate(new Date(), values.dateFormat), dateFont, ink);
        if (session.current !== started) return;
      }
      const signature = signatureMark(shown, picture, at);
      const id = `p${(minted.current += 1)}`;
      const added: Placement[] = [
        {
          id,
          kind: 'signature',
          page: current,
          mark: signature.mark,
          ratio: signature.ratio,
          image: assetIndex(picture),
        },
      ];
      if (stamp) {
        const date = dateMark(signature.mark, shown, stamp);
        added.push({
          id: `p${(minted.current += 1)}`,
          kind: 'date',
          page: current,
          mark: date.mark,
          ratio: date.ratio,
          image: assetIndex(stamp),
        });
      }
      edited();
      setPlacements((before) => [...before, ...added]);
      setSelected(id);
      // A signature is on a page: a result is likely, so the bar that will hold it is fetched now.
      preloadResultBar();
    } catch (error) {
      if (session.current === started && !isAbortError(error)) setProblem(error);
    } finally {
      placing.current = false;
    }
  }

  function change(id: string, mark: Mark) {
    edited();
    setPlacements((before) => before.map((item) => (item.id === id ? { ...item, mark } : item)));
  }

  function remove(id: string) {
    if (running) return;
    edited();
    setPlacements((before) => {
      const removed = before.find((item) => item.id === id);
      const next = before.filter((item) => item.id !== id);
      if (removed && !next.some((item) => item.image === removed.image)) {
        const asset = assets.current[removed.image];
        if (asset) {
          URL.revokeObjectURL(asset.url);
          assets.current[removed.image] = null;
        }
      }
      return next;
    });
    setSelected((before) => (before === id ? null : before));
  }

  function removeAll() {
    if (running) return;
    edited();
    for (const asset of assets.current) {
      if (asset) URL.revokeObjectURL(asset.url);
    }
    assets.current = [];
    setPlacements([]);
    setSelected(null);
  }

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  /** A protected file cannot be written into, so its pages are drawn and saved as pictures. */
  async function flatten(source: OpenedPdf, signal: AbortSignal, report: (p: Progress) => void) {
    const { createRasterPdf, rasterSize } = await import('@/engines/pdf-page-raster');
    const writer = await createRasterPdf();
    const bitmaps = new Map<number, ImageBitmap>();
    const reduced: number[] = [];
    let lowest = FLATTEN_DPI;
    try {
      for (let number = 1; number <= source.pageCount; number += 1) {
        signal.throwIfAborted();
        report({
          fraction: (number - 1) / source.pageCount,
          label: s.flatteningPage(number, source.pageCount),
        });
        const { canvas, shown: size } = await drawPage(
          source.pdf,
          number,
          (pageSize) => {
            const pixels = rasterSize(pageSize.width, pageSize.height, FLATTEN_DPI);
            if (pixels.reduced) reduced.push(number);
            lowest = Math.min(lowest, pixels.dpi);
            return pixels;
          },
          signal,
        );
        try {
          const context = canvas.getContext('2d');
          if (!context) throw new ToolError(s.noCanvas);
          // Reset whatever state pdf.js left on the context so each signature lands cleanly.
          context.setTransform(1, 0, 0, 1, 0, 0);
          context.globalAlpha = 1;
          context.globalCompositeOperation = 'source-over';
          context.filter = 'none';
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          for (const item of placements) {
            if (item.page !== number) continue;
            const asset = assets.current[item.image];
            if (!asset) throw new ToolError(s.missingImage);
            let bitmap = bitmaps.get(item.image);
            if (!bitmap) {
              bitmap = await createImageBitmap(bytesToBlob(asset.picture.png, 'image/png'));
              bitmaps.set(item.image, bitmap);
            }
            const box = markToBox(clampMark(item.mark), canvas);
            context.drawImage(bitmap, box.x, box.y, box.width, box.height);
          }
          signal.throwIfAborted();
          const jpeg = await canvasToBlob(canvas, 'image/jpeg', FLATTEN_QUALITY);
          await writer.addPage(size.width, size.height, {
            kind: 'jpeg',
            bytes: new Uint8Array(await jpeg.arrayBuffer()),
          });
        } finally {
          releaseCanvas(canvas);
        }
      }
      signal.throwIfAborted();
      report({ fraction: null, label: s.savingFile });
      return {
        bytes: await writer.save(),
        reduced: reduced.length > 0 ? { count: reduced.length, dpi: lowest } : null,
      };
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close();
    }
  }

  async function save() {
    if (!opened || running) return;
    if (placements.length === 0) {
      setProblem(new ToolError(s.nothingPlacedYet));
      return;
    }
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const report = (next: Progress) => {
      if (job.current === controller && !signal.aborted) setProgress(next);
    };
    setProblem(null);
    setSaved(null);
    setProgress({ fraction: null, label: s.reading });
    const name = signedName(opened.file.name);
    const count = summarize(placements);
    try {
      if (opened.protection !== 'none') {
        const made = await flatten(opened, signal, report);
        if (job.current !== controller || signal.aborted) return;
        setSaved({
          name,
          blob: bytesToBlob(made.bytes, 'application/pdf'),
          signatures: count.signatures,
          pages: count.pages,
          flattened: true,
          reduced: made.reduced,
          hadDigitalSignature: false,
        });
      } else {
        report({ fraction: null, label: s.embedding });
        const images: Uint8Array[] = [];
        const remap = new Map<number, number>();
        const marks = placements.map(({ page: on, mark, image }) => {
          let mapped = remap.get(image);
          if (mapped === undefined) {
            const asset = assets.current[image];
            if (!asset) throw new ToolError(s.missingImage);
            mapped = images.length;
            images.push(asset.picture.png);
            remap.set(image, mapped);
          }
          return { page: on, mark, image: mapped };
        });
        const result = await worker.run(
          // The worker gets copies: the document stays open here for another save.
          (api) => api.sign(opened.bytes, images, marks),
          signal,
        );
        if (job.current !== controller || signal.aborted) return;
        setSaved({
          name,
          blob: bytesToBlob(result.bytes, 'application/pdf'),
          signatures: count.signatures,
          pages: count.pages,
          flattened: false,
          reduced: null,
          hadDigitalSignature: result.hadDigitalSignature,
        });
      }
    } catch (error) {
      if (job.current !== controller || signal.aborted || isAbortError(error)) return;
      setProblem(error);
    } finally {
      if (job.current === controller) {
        job.current = null;
        worker.terminate();
        setProgress(null);
      }
    }
  }

  const outputs = useMemo(() => (saved ? [{ name: saved.name, blob: saved.blob }] : []), [saved]);
  const canSave = opened !== null && placements.length > 0 && !running;
  const runKeys = useRunShortcut(
    canSave
      ? () => {
          setStartedWithFocus(false);
          void save();
        }
      : undefined,
  );
  const showBar = running || saved !== null;

  return (
    <>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact
        disabled={running}
        onFiles={onChooseFiles}
        title={s.dropTitle}
        hint={s.dropHint}
      />
      {refusal ? <ErrorNotice error={refusal} /> : null}
      {warning ? <Notice tone="warn">{warning}</Notice> : null}

      {state.status === 'opening' ? <ProgressBar value={null} label={s.opening} /> : null}
      {state.status === 'failed' ? <ErrorNotice error={state.error} /> : null}
      {state.status === 'locked' ? (
        <PasswordPrompt
          name={file.name}
          note={s.protectedNote}
          wrongPassword={state.wrongPassword}
          trying={state.trying}
          onSubmit={unlock}
        />
      ) : null}

      {opened ? (
        <>
          {flattening ? (
            <Notice tone="warn">
              <p>{s.flattenedNotice}</p>
              <p className="mt-1">{s.flattenedHelp}</p>
            </Notice>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
            <div className="flex min-w-0 flex-col gap-4">
              <Pane title={s.signatureTitle}>
                <div className="flex flex-col gap-4">
                  <SignaturePanel ref={panel} values={values} set={set} disabled={running} />
                  <Toggle
                    label={s.addDate}
                    hint={s.addDateHelp}
                    checked={values.addDate}
                    onChange={(next) => set('addDate', next)}
                  />
                  {values.addDate ? (
                    <Select
                      label={s.dateFormat}
                      value={values.dateFormat}
                      onChange={(next) => set('dateFormat', next)}
                      options={dateOptions}
                    />
                  ) : null}
                  <Button
                    variant={placements.length === 0 ? 'primary' : 'secondary'}
                    icon={<PenLine aria-hidden="true" />}
                    disabled={running || !shown}
                    onClick={() => void place()}
                  >
                    {s.addToPage}
                  </Button>
                </div>
              </Pane>

              <Pane
                title={s.placedTitle}
                actions={
                  placements.length > 0 ? (
                    <IconButton
                      label={s.removeAll}
                      icon={<Trash2 aria-hidden="true" />}
                      disabled={running}
                      onClick={removeAll}
                    />
                  ) : null
                }
              >
                {placements.length === 0 ? (
                  <p className="text-sm text-ink-soft">{s.nothingPlaced}</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {numbered.map(({ item, label }) => (
                      <li key={item.id} className="flex min-w-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-current={item.id === selected ? 'true' : undefined}
                          className="min-w-0 flex-1 justify-start"
                          onClick={() => {
                            setPage(item.page);
                            setSelected(item.id);
                          }}
                        >
                          <span className="truncate">{s.itemOnPage(label, item.page)}</span>
                        </Button>
                        <IconButton
                          label={s.removeItem(label, item.page)}
                          icon={<X aria-hidden="true" />}
                          disabled={running}
                          onClick={() => remove(item.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </Pane>
            </div>

            <Pane
              title={s.documentTitle}
              flush
              actions={
                <PageNav
                  page={current}
                  pageCount={pageCount}
                  marksHere={marks.length}
                  disabled={running}
                  onPage={(next) => {
                    setPage(Math.min(pageCount, Math.max(1, next)));
                    setSelected(null);
                  }}
                />
              }
              footer={
                <span role="status">
                  {placements.length === 0
                    ? s.summaryEmpty
                    : s.summary(totals.signatures, totals.dates, totals.pages)}
                </span>
              }
            >
              <div className="flex flex-col gap-3 bg-sunken/60 p-3 inset-shadow-well sm:p-4">
                <PdfStage
                  pdf={opened.pdf}
                  pageNumber={current}
                  label={s.pageLabel(current, pageCount)}
                  marks={marks}
                  selected={selected}
                  onSelect={setSelected}
                  onChange={change}
                  onRemove={remove}
                  // A click on paper lets go of a selected signature first, and places one next time.
                  onPlace={(point) => (selected ? setSelected(null) : void place(point))}
                  onShown={(size) =>
                    setMeasured((before) =>
                      before?.page === current &&
                      before.size.width === size.width &&
                      before.size.height === size.height
                        ? before
                        : { page: current, size },
                    )
                  }
                  onError={setProblem}
                  className="max-w-3xl"
                  renderMark={(item) => {
                    const placed = placements.find((each) => each.id === item.id);
                    const asset = placed ? assets.current[placed.image] : undefined;
                    return asset ? (
                      <img
                        src={asset.url}
                        alt=""
                        draggable={false}
                        className="pointer-events-none block size-full"
                      />
                    ) : null;
                  }}
                />
                <p className="text-xs text-ink-soft touch:hidden">{s.placeHint}</p>
                <p className="hidden text-xs text-ink-soft touch:block">{s.placeHintTouch}</p>
              </div>
            </Pane>
          </div>

          <p className="text-xs text-ink-soft touch:hidden">{s.keysHelp}</p>

          {showBar ? (
            <LazyResultBar
              region
              status={running ? 'working' : 'done'}
              headline={saved ? s.signedHeadline(saved.signatures, saved.pages) : s.save}
              detail={saved ? (saved.flattened ? s.flattenedDetail : s.keptText) : undefined}
              outputs={outputs}
              progress={progress?.fraction ?? null}
              progressLabel={progress?.label}
              onCancel={cancel}
              onRunAgain={canSave ? () => void save() : undefined}
              runAgainLabel={s.saveAgain}
              runShortcut={runKeys}
              takeFocus={startedWithFocus}
              next={runtime?.next}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="lg"
                disabled={!canSave}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title={runKeys ? s.withShortcut(s.save, runKeys) : undefined}
                onClick={(event) => {
                  // The button gives way to the bar: if the keyboard was on it, Cancel takes it over.
                  setStartedWithFocus(document.activeElement === event.currentTarget);
                  void save();
                }}
              >
                {s.save}
              </Button>
            </div>
          )}
          {problem ? <ErrorNotice error={problem} /> : null}
          {saved?.reduced ? (
            <Notice tone="warn" role="status">
              {s.reducedPages(saved.reduced.count, saved.reduced.dpi)}
            </Notice>
          ) : null}
          {saved?.hadDigitalSignature ? (
            <Notice tone="warn" role="status">
              {s.hadDigitalSignature}
            </Notice>
          ) : null}
          <Notice tone="info">{s.notCryptographic}</Notice>
        </>
      ) : null}
    </>
  );
}
