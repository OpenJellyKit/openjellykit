'use client';

import {
  ArrowDown,
  ArrowUp,
  ListIndentDecrease,
  ListIndentIncrease,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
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
  NumberInput,
  Pane,
  ProgressBar,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  canIndent,
  canMoveDown,
  canMoveUp,
  canOutdent,
  entryProblem,
  indent,
  insertAfter,
  moveDown,
  moveUp,
  outdent,
  outlineChanged,
  outputName,
  removeEntry,
  type Entry,
  type Outline,
} from './logic';
import { fields } from './options';
import type { OutlineWorkerApi } from './outline.worker';
import { s } from './strings';

const worker = createWorkerClient<OutlineWorkerApi>(
  () => new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { file: File; outline: Outline };
type Saved = { name: string; blob: Blob };

export default function PdfBookmarksEditor() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values: options, set } = useFieldValues(fields);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const running = useRef<AbortController | null>(null);
  const nextKey = useRef(1_000_000);

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  function begin(): AbortController {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    return controller;
  }

  function finish(controller: AbortController) {
    if (running.current === controller) {
      running.current = null;
      setBusy(null);
    }
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    setSaved(null);
    if (refusal) {
      running.current?.abort();
      running.current = null;
      setBusy(null);
      setError(refusal);
      return;
    }
    const controller = begin();
    const { signal } = controller;
    setError(null);
    setLoaded(null);
    setBusy('reading');
    try {
      const outline = await worker.run((api) => api.read(file), signal);
      if (running.current !== controller || signal.aborted) return;
      setLoaded({ file, outline });
      setEntries(outline.entries);
      set('showPanel', outline.showPanel || outline.entries.length === 0);
    } catch (thrown) {
      if (running.current !== controller || signal.aborted || isAbortError(thrown)) return;
      setError(thrown);
    } finally {
      finish(controller);
    }
  }

  async function save() {
    if (!loaded) return;
    const controller = begin();
    const { signal } = controller;
    setError(null);
    setSaved(null);
    setBusy('saving');
    try {
      const bytes = await worker.run(
        (api) => api.write(loaded.file, entries, { showPanel: options.showPanel }),
        signal,
      );
      if (running.current !== controller || signal.aborted) return;
      setSaved({
        name: outputName(loaded.file.name),
        blob: bytesToBlob(bytes, 'application/pdf'),
      });
    } catch (thrown) {
      if (running.current !== controller || signal.aborted || isAbortError(thrown)) return;
      setError(thrown);
    } finally {
      finish(controller);
    }
  }

  function change(next: Entry[]) {
    setSaved(null);
    setEntries(next);
  }

  function update(index: number, patch: Partial<Entry>) {
    change(entries.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)));
  }

  function add(after: number) {
    const anchor = entries[after];
    const entry: Entry = {
      key: nextKey.current++,
      source: null,
      title: s.newTitle,
      page: anchor?.page ?? 1,
      depth: 0,
      open: false,
    };
    change(insertAfter(entries, after, entry));
  }

  const outline = loaded?.outline;
  const pageCount = outline?.pageCount ?? 0;
  const problems = entries.map((entry) => entryProblem(entry, pageCount));
  const changed = outline ? outlineChanged(outline, entries, options.showPanel) : false;
  const canSave =
    outline !== undefined &&
    busy === null &&
    changed &&
    pageCount > 0 &&
    problems.every((problem) => problem === null);

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={loaded !== null}
        disabled={busy === 'saving'}
      />
      {busy === 'reading' && <ProgressBar value={null} label={s.reading} />}
      {error !== null && <ErrorNotice error={error} />}
      {loaded && outline ? (
        <Pane title={s.listTitle} footer={s.fileFacts(loaded.file.name, entries.length, pageCount)}>
          <div className="flex flex-col gap-4">
            {outline.truncated && (
              <Notice tone="warn">{s.truncated(outline.entries.length)}</Notice>
            )}
            {entries.length === 0 ? (
              <p className="text-sm text-ink-soft">{s.none}</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {entries.map((entry, index) => {
                  const position = index + 1;
                  const problem = problems[index] ?? null;
                  const indentRem = Math.min(entry.depth, 6) * 1.25;
                  return (
                    <li
                      key={entry.key}
                      className="flex flex-col gap-2 rounded-md border border-line p-3"
                      style={{ marginInlineStart: `${indentRem}rem` }}
                    >
                      <div className="flex flex-wrap items-end gap-3">
                        <TextInput
                          className="min-w-0 flex-[1_1_12rem]"
                          label={s.titleOf(position)}
                          hint={s.level(entry.depth)}
                          value={entry.title}
                          onChange={(title) => update(index, { title })}
                          error={problem?.on === 'title' ? problem.message : undefined}
                        />
                        {entry.page !== null ? (
                          <NumberInput
                            className="w-32"
                            label={s.pageOf(position)}
                            value={entry.page}
                            min={1}
                            max={pageCount}
                            step={1}
                            onChange={(page) => update(index, { page })}
                            error={problem?.on === 'page' ? problem.message : undefined}
                          />
                        ) : null}
                      </div>
                      {entry.page === null ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm text-ink-soft">{s.otherTarget}</p>
                          <Button size="sm" onClick={() => update(index, { page: 1 })}>
                            {s.pointAtPage}
                          </Button>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1">
                        <IconButton
                          label={s.moveUp(position)}
                          icon={<ArrowUp aria-hidden="true" />}
                          disabled={!canMoveUp(entries, index)}
                          onClick={() => change(moveUp(entries, index))}
                        />
                        <IconButton
                          label={s.moveDown(position)}
                          icon={<ArrowDown aria-hidden="true" />}
                          disabled={!canMoveDown(entries, index)}
                          onClick={() => change(moveDown(entries, index))}
                        />
                        <IconButton
                          label={s.outdent(position)}
                          icon={<ListIndentDecrease aria-hidden="true" />}
                          disabled={!canOutdent(entries, index)}
                          onClick={() => change(outdent(entries, index))}
                        />
                        <IconButton
                          label={s.indent(position)}
                          icon={<ListIndentIncrease aria-hidden="true" />}
                          disabled={!canIndent(entries, index)}
                          onClick={() => change(indent(entries, index))}
                        />
                        <IconButton
                          label={s.addAfter(position)}
                          icon={<Plus aria-hidden="true" />}
                          onClick={() => add(index)}
                        />
                        <IconButton
                          label={s.remove(position)}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => change(removeEntry(entries, index))}
                        />
                        {(entries[index + 1]?.depth ?? 0) > entry.depth ? (
                          <Toggle
                            className="ms-2"
                            label={s.expanded(position)}
                            checked={entry.open}
                            onChange={(open) => update(index, { open })}
                          />
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {pageCount === 0 ? (
              <Notice tone="warn">{s.noPages}</Notice>
            ) : (
              <Button className="self-start" onClick={() => add(entries.length - 1)}>
                <Plus aria-hidden="true" className="size-4" />
                {s.add}
              </Button>
            )}
            <FieldsForm
              fields={fields}
              values={options}
              onChange={(key, value) => {
                setSaved(null);
                set(key, value);
              }}
              layout="stack"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
                {busy === 'saving' ? s.saving : s.save}
              </Button>
              <Button
                disabled={busy !== null || !changed}
                onClick={() => {
                  setSaved(null);
                  setEntries(outline.entries);
                  set('showPanel', outline.showPanel || outline.entries.length === 0);
                }}
              >
                {s.reset}
              </Button>
            </div>
            {busy === 'saving' && <ProgressBar value={null} label={s.saving} />}
            <div role="status" aria-live="polite">
              {saved !== null ? (
                <Notice
                  tone="ok"
                  actions={
                    <DownloadButton
                      filename={saved.name}
                      content={saved.blob}
                      label={s.download}
                      variant="primary"
                    />
                  }
                >
                  {s.saved(saved.name)}
                </Notice>
              ) : (
                !changed && <p className="text-sm text-ink-soft">{s.unchanged}</p>
              )}
            </div>
          </div>
        </Pane>
      ) : (
        busy === null &&
        error === null && <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      )}
    </ToolLayout>
  );
}
