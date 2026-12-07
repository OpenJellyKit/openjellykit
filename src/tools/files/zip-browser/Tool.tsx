'use client';

import { Eye, File as FileIcon, Folder, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import {
  bytesToBlob,
  canvasToBlob,
  context2d,
  createCanvas,
  fileNameOf,
  releaseCanvas,
} from '@/lib/files';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  TextInput,
  ToolLayout,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  blobReader,
  buildSampleArchive,
  buildTreeRows,
  describePreview,
  filterRows,
  formatDosTime,
  formatSaved,
  readEntry,
  readZipListing,
  spaceSaved,
  summarise,
  summaryReadout,
  type Preview,
  type TreeRow,
  type ZipEntry,
  type ZipListing,
} from './logic';
import { s } from './strings';

/*
 * No shell lets a person pick one entry out of a result and look inside it,
 * so this tool is composed from the UI kit. Only the archive's directory is
 * read when it is opened; an entry's bytes are read (as a slice of the file)
 * and decompressed only when its Preview button is pressed.
 */

const PAGE_ROWS = 400;

type Archive = {
  file: Blob;
  name: string;
  listing: ZipListing;
  rows: TreeRow[];
  warning: string | null;
};

type Selection =
  | { entry: ZipEntry; status: 'loading' }
  | { entry: ZipEntry; status: 'error'; error: unknown }
  | { entry: ZipEntry; status: 'ready'; preview: Preview; blob: Blob };

/** Draws a small landscape for the sample archive, so it has a real image to preview. */
async function drawSampleImage(): Promise<Uint8Array | null> {
  const canvas = createCanvas(160, 96);
  try {
    const context = context2d(canvas);
    const sky = context.createLinearGradient(0, 0, 0, 96);
    sky.addColorStop(0, '#8ec5e8');
    sky.addColorStop(1, '#e8f3f8');
    context.fillStyle = sky;
    context.fillRect(0, 0, 160, 96);
    context.fillStyle = '#5f9e4a';
    context.beginPath();
    context.moveTo(0, 70);
    context.quadraticCurveTo(60, 50, 160, 66);
    context.lineTo(160, 96);
    context.lineTo(0, 96);
    context.fill();
    context.fillStyle = '#f2c94c';
    context.beginPath();
    context.arc(124, 24, 12, 0, Math.PI * 2);
    context.fill();
    return new Uint8Array(await (await canvasToBlob(canvas, 'image/png')).arrayBuffer());
  } catch {
    // The sample still has text files to show without the picture.
    return null;
  } finally {
    releaseCanvas(canvas);
  }
}

export default function ZipBrowser() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const [archive, setArchive] = useState<Archive | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(PAGE_ROWS);
  const [selection, setSelection] = useState<Selection | null>(null);
  const openJob = useRef(0);
  const previewJob = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const previewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      openJob.current += 1;
      previewJob.current?.abort();
      previewJob.current = null;
    };
  }, []);

  async function open(file: Blob, name: string) {
    const refusal = checkFile({ name, size: file.size });
    if (refusal) {
      setError(refusal);
      return;
    }
    const job = ++openJob.current;
    previewJob.current?.abort();
    previewJob.current = null;
    setOpening(true);
    setError(null);
    setArchive(null);
    setSelection(null);
    setFilter('');
    setLimit(PAGE_ROWS);
    try {
      const listing = await readZipListing(blobReader(file), file.size);
      if (job !== openJob.current || !mounted.current) return;
      setArchive({
        file,
        name,
        listing,
        rows: buildTreeRows(listing.entries),
        warning: warnFile({ name, size: file.size }),
      });
    } catch (caught) {
      if (job === openJob.current && mounted.current) setError(caught);
    } finally {
      if (job === openJob.current && mounted.current) setOpening(false);
    }
  }

  async function loadSample() {
    const bytes = await buildSampleArchive(await drawSampleImage());
    if (!mounted.current) return;
    await open(bytesToBlob(bytes, 'application/zip'), s.sampleName);
  }

  function close() {
    openJob.current++;
    previewJob.current?.abort();
    previewJob.current = null;
    setArchive(null);
    setSelection(null);
    setError(null);
    setOpening(false);
  }

  async function preview(entry: ZipEntry) {
    if (!archive) return;
    previewJob.current?.abort();
    const controller = new AbortController();
    previewJob.current = controller;
    setSelection({ entry, status: 'loading' });
    previewHeading.current?.focus();
    try {
      const bytes = await readEntry(blobReader(archive.file), archive.file.size, entry, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || !mounted.current) return;
      const shown = describePreview(bytes);
      const blob = bytesToBlob(
        bytes,
        shown.kind === 'image' ? shown.mime : 'application/octet-stream',
      );
      setSelection({ entry, status: 'ready', preview: shown, blob });
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught) || !mounted.current) return;
      setSelection({ entry, status: 'error', error: caught });
    } finally {
      if (previewJob.current === controller) previewJob.current = null;
    }
  }

  const visible = useMemo(
    () => (archive ? filterRows(archive.rows, filter) : []),
    [archive, filter],
  );
  const readout = useMemo(
    () =>
      archive
        ? summaryReadout(
            archive.listing,
            summarise(archive.listing.entries, archive.rows),
            archive.file.size,
          )
        : null,
    [archive],
  );

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(archive)}
        title={s.dropTitle}
        hint={s.dropHint}
        onFiles={(files) => {
          const [file] = files;
          if (file) void open(file, file.name);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles aria-hidden="true" />}
          onClick={() => void loadSample()}
        >
          {s.loadSample}
        </Button>
        {archive ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={close}>
            {s.clear}
          </Button>
        ) : null}
      </div>

      {error ? <ErrorNotice error={error} /> : null}
      {opening ? <ProgressBar label={s.reading} /> : null}

      {!archive && !opening && !error ? (
        <Pane title={s.contents}>
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        </Pane>
      ) : null}

      {archive && readout ? (
        <>
          {archive.warning ? <Notice tone="warn">{archive.warning}</Notice> : null}
          <Pane title={s.summary}>
            <div role="status">
              <Readout data={readout} />
            </div>
          </Pane>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Pane
              title={s.contents}
              flush
              footer={
                visible.length > 0
                  ? s.showingOf(Math.min(limit, visible.length), visible.length)
                  : null
              }
            >
              <div className="border-b border-line p-3">
                <TextInput
                  label={s.filter}
                  value={filter}
                  placeholder={s.filterPlaceholder}
                  onChange={(next) => {
                    setFilter(next);
                    setLimit(PAGE_ROWS);
                  }}
                />
              </div>
              {visible.length === 0 ? (
                <p className="p-4 text-sm text-ink-soft">{s.noMatches}</p>
              ) : (
                <EntryTable
                  rows={visible.slice(0, limit)}
                  selected={selection?.entry ?? null}
                  onPreview={(entry) => void preview(entry)}
                />
              )}
              {visible.length > limit ? (
                <div className="border-t border-line p-3">
                  <Button size="sm" onClick={() => setLimit((current) => current + PAGE_ROWS)}>
                    {s.showMore(Math.min(PAGE_ROWS, visible.length - limit))}
                  </Button>
                </div>
              ) : null}
            </Pane>
            <Pane title={s.previewTitle} className="lg:sticky lg:top-4 lg:self-start">
              <h3
                ref={previewHeading}
                tabIndex={-1}
                className="mb-3 font-mono text-sm break-all text-ink focus:outline-none"
              >
                {selection ? selection.entry.path : null}
              </h3>
              <PreviewBody selection={selection} />
            </Pane>
          </div>
        </>
      ) : null}
    </ToolLayout>
  );
}

function EntryTable({
  rows,
  selected,
  onPreview,
}: {
  rows: TreeRow[];
  selected: ZipEntry | null;
  onPreview: (entry: ZipEntry) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-sunken text-left text-xs text-ink-soft">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colName}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {s.colSize}
            </th>
            <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">
              {s.colPacked}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {s.colSaved}
            </th>
            <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">
              {s.colModified}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              <span className="sr-only">{s.colAction}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isSelected =
              row.kind === 'file' && selected !== null && row.entry?.index === selected.index;
            return (
              <tr
                key={`${row.kind}:${row.entry?.index ?? row.path}`}
                className={isSelected ? 'bg-accent-soft' : 'border-t border-line'}
              >
                <th scope="row" className="max-w-0 px-3 py-1.5 text-left font-normal">
                  <span
                    className="flex min-w-0 items-center gap-2"
                    style={{ paddingLeft: `${Math.min(row.depth, 12) * 1}rem` }}
                  >
                    {row.kind === 'folder' ? (
                      <Folder aria-hidden="true" className="size-4 shrink-0 text-accent-text" />
                    ) : (
                      <FileIcon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                    )}
                    <span className="truncate" title={row.path}>
                      {row.name}
                    </span>
                    {row.kind === 'folder' ? <span className="sr-only">{s.folder}</span> : null}
                  </span>
                </th>
                <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">
                  {formatBytes(row.size)}
                </td>
                <td className="hidden px-3 py-1.5 text-right whitespace-nowrap tabular-nums sm:table-cell">
                  {formatBytes(row.compressedSize)}
                </td>
                <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">
                  {formatSaved(spaceSaved(row.size, row.compressedSize))}
                </td>
                <td className="hidden px-3 py-1.5 whitespace-nowrap tabular-nums md:table-cell">
                  {formatDosTime(row.modified)}
                </td>
                <td className="px-3 py-1 text-right">
                  {row.kind === 'file' && row.entry ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Eye aria-hidden="true" />}
                      aria-label={s.previewOf(row.path)}
                      aria-pressed={isSelected}
                      onClick={() => row.entry && onPreview(row.entry)}
                    >
                      <span className="hidden sm:inline">{s.preview}</span>
                    </Button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PreviewBody({ selection }: { selection: Selection | null }) {
  if (!selection) return <p className="text-sm text-ink-soft">{s.previewEmpty}</p>;
  if (selection.status === 'loading') return <ProgressBar label={s.inflating} />;
  if (selection.status === 'error') return <ErrorNotice error={selection.error} />;
  const { preview, blob, entry } = selection;
  return (
    <div className="space-y-3" role="status">
      <PreviewContent preview={preview} blob={blob} path={entry.path} />
      <DownloadButton
        size="sm"
        filename={fileNameOf(entry.path)}
        content={blob}
        label={s.downloadEntry}
      />
    </div>
  );
}

function PreviewContent({ preview, blob, path }: { preview: Preview; blob: Blob; path: string }) {
  const imageUrl = useObjectUrl(preview.kind === 'image' ? blob : null);
  switch (preview.kind) {
    case 'empty':
      return <p className="text-sm text-ink-soft">{s.emptyFile}</p>;
    case 'image':
      return imageUrl ? (
        <img
          src={imageUrl}
          alt={s.imageAlt(path)}
          className="max-h-96 max-w-full rounded-md border border-line bg-sunken object-contain"
        />
      ) : null;
    case 'text':
      return (
        <>
          {preview.truncated ? (
            <Notice tone="info">
              {s.textTruncated(formatNumber(preview.text.length), formatNumber(preview.totalChars))}
            </Notice>
          ) : null}
          <pre
            tabIndex={0}
            className="max-h-96 overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-xs break-words whitespace-pre-wrap"
          >
            {preview.text}
          </pre>
        </>
      );
    case 'binary':
      return (
        <>
          <p className="text-sm text-ink-soft">{s.binaryNote(preview.shownBytes)}</p>
          <pre
            tabIndex={0}
            className="max-h-96 overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-xs"
          >
            {preview.hex}
          </pre>
        </>
      );
  }
}
