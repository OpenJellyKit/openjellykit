'use client';

import { BookOpen, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '@/engines/markdown';
import { baseName } from '@/lib/files';
import {
  Button,
  Card,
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
  SafeHtml,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { keepLocalOnly } from './local-only';
import {
  codeScript,
  notebookSummary,
  parseNotebook,
  type Cell,
  type Notebook,
  type Output,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * No shell renders a document of mixed text, code and pictures, so this
 * viewer is composed from the UI kit. All HTML from the notebook (rendered
 * Markdown, HTML outputs) has remote resources removed and is then
 * sanitised by <SafeHtml>; images are shown only from embedded data.
 */

const PAGE_CELLS = 150;

const PROSE =
  'min-w-0 break-words text-[15px] leading-7 text-ink [&_a]:text-accent-text [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_blockquote]:text-ink-soft [&_code]:rounded [&_code]:bg-sunken [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px] [&_h1]:mt-4 [&_h1]:mb-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1:first-child]:mt-0 [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_hr]:my-4 [&_hr]:border-line [&_img]:max-w-full [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-sunken [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-2 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:bg-sunken [&_th]:px-2 [&_th]:py-1 [&_th]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6';

const PRE =
  'overflow-x-auto rounded-md bg-sunken p-3 font-mono text-[13px] leading-5 whitespace-pre text-ink scrollbar-slim';

function MarkdownBlock({ source }: { source: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    renderMarkdown(source, { gfm: true, breaks: false }).then(
      (rendered) => {
        if (alive) setHtml(keepLocalOnly(rendered).html);
      },
      () => {
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [source]);
  if (failed) return <pre className={PRE}>{source}</pre>;
  return html === null ? null : <SafeHtml html={html} className={PROSE} />;
}

function HtmlBlock({ html }: { html: string }) {
  const local = useMemo(() => keepLocalOnly(html).html, [html]);
  return <SafeHtml html={local} className={`${PROSE} overflow-x-auto`} />;
}

function OutputBlock({ output, count }: { output: Output; count: string }) {
  switch (output.kind) {
    case 'stream':
      return (
        <div className="flex flex-col gap-1">
          {output.name === 'stderr' ? <p className="label-caps text-warn">{s.stderr}</p> : null}
          <pre className={output.name === 'stderr' ? `${PRE} bg-warn-soft` : PRE}>
            {output.text}
          </pre>
          {output.truncated ? <p className="text-sm text-ink-soft">{s.truncated}</p> : null}
        </div>
      );
    case 'text':
      return (
        <div className="flex flex-col gap-1">
          <pre className={PRE}>{output.text}</pre>
          {output.truncated ? <p className="text-sm text-ink-soft">{s.truncated}</p> : null}
        </div>
      );
    case 'image':
      return (
        <img
          src={output.dataUrl}
          alt={s.outputImage(count)}
          className="h-auto max-w-full rounded-md bg-surface"
        />
      );
    case 'html':
      return <HtmlBlock html={output.html} />;
    case 'markdown':
      return <MarkdownBlock source={output.source} />;
    case 'error':
      return (
        <div className="flex flex-col gap-1 rounded-md border border-danger bg-danger-soft p-3">
          <p className="font-mono text-sm font-semibold text-danger">
            {s.errorTitle(output.name, output.value)}
          </p>
          {output.traceback ? (
            <pre className="scrollbar-slim overflow-x-auto font-mono text-[13px] leading-5 whitespace-pre text-ink">
              {output.traceback}
            </pre>
          ) : null}
        </div>
      );
    case 'unshown':
      return <p className="text-sm text-ink-soft italic">{s.unshown(output.mime)}</p>;
  }
}

function CellView({
  cell,
  showCode,
  showOutputs,
}: {
  cell: Cell;
  showCode: boolean;
  showOutputs: boolean;
}) {
  if (cell.kind === 'markdown') return <MarkdownBlock source={cell.source} />;
  if (cell.kind === 'raw') {
    return (
      <div className="flex flex-col gap-1">
        <p className="label-caps text-ink-faint">{s.rawCell}</p>
        <pre className={PRE}>{cell.source}</pre>
      </div>
    );
  }
  const count = cell.count === null ? ' ' : String(cell.count);
  const outputs = showOutputs ? cell.outputs : [];
  if (!showCode && outputs.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {showCode ? (
        <div className="flex flex-col gap-1">
          <p className="label-caps text-accent-text">{s.input(count)}</p>
          <pre className={`${PRE} border-l-4 border-accent-line`}>{cell.source}</pre>
        </div>
      ) : null}
      {outputs.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="label-caps text-ink-faint">{s.output(count)}</p>
          {outputs.map((output, index) => (
            <OutputBlock key={index} output={output} count={count} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function NotebookViewer() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [doc, setDoc] = useState<{ name: string; notebook: Notebook } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [opening, setOpening] = useState(false);
  const [limit, setLimit] = useState(PAGE_CELLS);
  const job = useRef(0);

  function show(name: string, text: string) {
    try {
      setDoc({ name, notebook: parseNotebook(text) });
      setError(null);
      setLimit(PAGE_CELLS);
    } catch (caught) {
      setError(caught);
    }
  }

  async function open(file: File) {
    const refusal = checkFile(file);
    setDoc(null);
    setError(refusal);
    if (refusal) return;
    const current = ++job.current;
    setOpening(true);
    try {
      const text = await file.text();
      if (current === job.current) show(file.name, text);
    } catch (caught) {
      if (current === job.current) setError(caught);
    } finally {
      if (current === job.current) setOpening(false);
    }
  }

  function close() {
    job.current++;
    setDoc(null);
    setError(null);
    setOpening(false);
  }

  const summary = useMemo(() => (doc ? notebookSummary(doc.notebook) : null), [doc]);
  const cells = doc?.notebook.cells ?? [];
  const visible = cells.slice(0, limit);
  const hasCode = cells.some((cell) => cell.kind === 'code');

  return (
    <ToolLayout>
      {doc ? (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-3">
          <p className="min-w-0 flex-1 truncate font-medium text-ink">{doc.name}</p>
          <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
          <div className="flex items-center gap-2">
            {hasCode ? (
              <DownloadButton
                filename={`${baseName(doc.name)}${doc.notebook.extension}`}
                content={() => codeScript(doc.notebook)}
                label={s.downloadCode}
              />
            ) : null}
            <IconButton label={s.close} icon={<X aria-hidden="true" />} onClick={close} />
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          <Dropzone
            accept={runtime?.files?.accept}
            multiple={false}
            title={s.dropTitle}
            hint={s.dropHint}
            onFiles={([file]) => {
              if (file) void open(file);
            }}
          />
          <div>
            <Button onClick={() => show(s.sampleName, s.sampleText)}>{s.sample}</Button>
          </div>
        </div>
      )}

      {opening ? <ProgressBar label={s.opening} /> : null}
      {error ? <ErrorNotice error={error} /> : null}

      {doc && summary ? (
        <>
          <Readout data={summary} />
          <Pane title={s.cellsRegion}>
            {cells.length === 0 ? (
              <Notice tone="info">{s.noCells}</Notice>
            ) : (
              <div className="flex flex-col gap-6">
                {visible.map((cell, index) => (
                  <CellView
                    key={index}
                    cell={cell}
                    showCode={values.code}
                    showOutputs={values.outputs}
                  />
                ))}
                {cells.length > limit ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-ink-soft">{s.hiddenCells(cells.length - limit)}</p>
                    <Button onClick={() => setLimit(limit + PAGE_CELLS)}>
                      {s.showMore(Math.min(PAGE_CELLS, cells.length - limit))}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </Pane>
        </>
      ) : !opening && !error ? (
        <EmptyState icon={<BookOpen aria-hidden="true" />} title={s.emptyTitle}>
          {s.emptyHint}
        </EmptyState>
      ) : null}
    </ToolLayout>
  );
}
