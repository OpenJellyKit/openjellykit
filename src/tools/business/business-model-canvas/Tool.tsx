'use client';

import {
  ArrowDown,
  ArrowUp,
  Eraser,
  FileDown,
  FileImage,
  FileText,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob, downloadText } from '@/lib/download';
import { isAbortError, ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { cx } from '@/lib/cx';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  CopyButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  TextArea,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { BoardWorkerApi } from './board.worker';
import {
  countNotes,
  emptyBoard,
  exportName,
  MAX_NOTE_CHARS,
  MAX_NOTES,
  MAX_TITLE_CHARS,
  parseBoardMarkdown,
  sampleBoard,
  TEMPLATE_IDS,
  TEMPLATES,
  toMarkdown,
  type Board,
  type SectionDef,
} from './logic';
import { fields, type TemplateId } from './options';
import { boardPng } from './paint';
import { s } from './strings';

/*
 * An editor of sections holding notes, with exports: no shell has that shape. The board lives in
 * this component's state only; Markdown export and import are how a person keeps it.
 */

const worker = createWorkerClient<BoardWorkerApi>(
  () => new Worker(new URL('./board.worker.ts', import.meta.url), { type: 'module' }),
);

type Note = { id: number; text: string };
type Draft = { title: string; notes: Record<string, Note[]> };
type Job =
  | { state: 'idle' }
  | { state: 'running'; label: string }
  | { state: 'done'; message: string; overflowed: number }
  | { state: 'error'; error: unknown };

// Where each section sits once the screen is wide enough for the whole canvas. Written out in
// full so the style compiler finds every class.
const NINE_PLACES = [
  'xl:col-start-1 xl:col-span-2 xl:row-start-1 xl:row-span-2',
  'xl:col-start-3 xl:col-span-2 xl:row-start-1',
  'xl:col-start-3 xl:col-span-2 xl:row-start-2',
  'xl:col-start-5 xl:col-span-2 xl:row-start-1 xl:row-span-2',
  'xl:col-start-7 xl:col-span-2 xl:row-start-1',
  'xl:col-start-7 xl:col-span-2 xl:row-start-2',
  'xl:col-start-9 xl:col-span-2 xl:row-start-1 xl:row-span-2',
  'xl:col-start-1 xl:col-span-5 xl:row-start-3',
  'xl:col-start-6 xl:col-span-5 xl:row-start-3',
];

let lastId = 0;
const nextId = () => (lastId += 1);

function toDraft(board: Board): Draft {
  const notes: Record<string, Note[]> = Object.create(null) as Record<string, Note[]>;
  for (const [key, list] of Object.entries(board.notes)) {
    notes[key] = list.map((text) => ({ id: nextId(), text }));
  }
  return { title: board.title, notes };
}

function toBoard(draft: Draft): Board {
  const notes: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const [key, list] of Object.entries(draft.notes)) notes[key] = list.map((note) => note.text);
  return { title: draft.title, notes };
}

function emptyDrafts(): Record<TemplateId, Draft> {
  const drafts = {} as Record<TemplateId, Draft>;
  for (const id of TEMPLATE_IDS) drafts[id] = toDraft(emptyBoard(id));
  return drafts;
}

export default function BusinessModelCanvas() {
  const { values, set } = useFieldValues(fields);
  const { checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const template = values.template;
  const def = TEMPLATES[template];
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const [refusal, setRefusal] = useState<unknown>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);

  const draft = drafts[template];
  const board = useMemo(() => toBoard(draft), [draft]);
  const count = countNotes(template, board);
  const anyContent = TEMPLATE_IDS.some(
    (id) => countNotes(id, toBoard(drafts[id])) > 0 || drafts[id].title.trim() !== '',
  );

  useEffect(() => {
    if (!anyContent) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = s.leaveWarning;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyContent]);

  useEffect(() => () => controller.current?.abort(), []);

  function update(change: (current: Draft) => Draft) {
    setDrafts((current) => ({ ...current, [template]: change(current[template]) }));
    setConfirmClear(false);
  }

  function updateNotes(key: string, change: (notes: Note[]) => Note[]) {
    update((current) => ({
      ...current,
      notes: { ...current.notes, [key]: change(current.notes[key] ?? []) },
    }));
  }

  function addNote(key: string) {
    const id = nextId();
    updateNotes(key, (notes) => [...notes, { id, text: '' }]);
    setFocusId(id);
  }

  function move(key: string, index: number, by: number) {
    updateNotes(key, (notes) => {
      const target = index + by;
      if (target < 0 || target >= notes.length) return notes;
      const next = [...notes];
      const [taken] = next.splice(index, 1);
      if (taken) next.splice(target, 0, taken);
      return next;
    });
  }

  async function openFile(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkTextFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    try {
      const opened = parseBoardMarkdown(await readText(file));
      setDrafts((current) => ({ ...current, [opened.template]: toDraft(opened.board) }));
      if (opened.template !== template) set('template', opened.template);
      setJob({
        state: 'done',
        message: s.opened(file.name, countNotes(opened.template, opened.board)),
        overflowed: 0,
      });
    } catch (error) {
      setRefusal(error);
    }
  }

  function requireNotes(): boolean {
    if (count > 0) return true;
    setJob({ state: 'error', error: new ToolError(s.emptyBoard) });
    return false;
  }

  async function exportPng() {
    if (!requireNotes()) return;
    setJob({ state: 'running', label: s.downloadPng });
    try {
      const { blob, overflowed } = await boardPng(template, board);
      downloadBlob(blob, `${exportName(template, board)}.png`);
      setJob({ state: 'done', message: s.saved(count), overflowed });
    } catch (error) {
      setJob({
        state: 'error',
        error: error instanceof ToolError ? error : new ToolError(s.pngFailed, { cause: error }),
      });
    }
  }

  async function exportPdf() {
    if (!requireNotes()) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setJob({ state: 'running', label: s.making });
    try {
      const result = await worker.run((api) => api.pdf(template, board), abort.signal);
      downloadBlob(
        new Blob([result.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        `${exportName(template, board)}.pdf`,
      );
      setJob({ state: 'done', message: s.saved(count), overflowed: result.overflowed });
    } catch (error) {
      setJob(isAbortError(error) ? { state: 'idle' } : { state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  function exportMarkdown() {
    if (!requireNotes()) return;
    downloadText(toMarkdown(template, board), `${exportName(template, board)}.md`, 'text/markdown');
    setJob({ state: 'done', message: s.saved(count), overflowed: 0 });
  }

  function clear() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setDrafts((current) => ({ ...current, [template]: toDraft(emptyBoard(template)) }));
    setConfirmClear(false);
    setJob({ state: 'done', message: s.cleared, overflowed: 0 });
  }

  const running = job.state === 'running';
  const nine = def.sections.length === 9;

  return (
    <ToolLayout>
      <Pane title={def.name}>
        <div className="flex flex-col gap-3">
          <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
          <TextInput
            label={s.title}
            value={draft.title}
            maxLength={MAX_TITLE_CHARS}
            placeholder={s.titlePlaceholder}
            onChange={(title) => update((current) => ({ ...current, title }))}
          />
        </div>
      </Pane>

      <div className={cx('grid gap-3', nine ? 'md:grid-cols-2 xl:grid-cols-10' : 'md:grid-cols-2')}>
        {def.sections.map((section, index) => (
          <SectionCard
            key={`${template}:${section.key}`}
            section={section}
            notes={draft.notes[section.key] ?? []}
            className={nine ? NINE_PLACES[index] : undefined}
            focusId={focusId}
            onFocused={() => setFocusId(null)}
            onAdd={() => addNote(section.key)}
            onEdit={(id, text) =>
              updateNotes(section.key, (notes) =>
                notes.map((note) => (note.id === id ? { ...note, text } : note)),
              )
            }
            onMove={(position, by) => move(section.key, position, by)}
            onRemove={(id) =>
              updateNotes(section.key, (notes) => notes.filter((note) => note.id !== id))
            }
          />
        ))}
      </div>

      <Pane title={s.export} footer={s.inMemory}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              icon={<FileImage aria-hidden="true" />}
              disabled={running}
              onClick={() => void exportPng()}
            >
              {s.downloadPng}
            </Button>
            <Button
              icon={<FileText aria-hidden="true" />}
              disabled={running}
              onClick={() => void exportPdf()}
            >
              {s.downloadPdf}
            </Button>
            <Button
              icon={<FileDown aria-hidden="true" />}
              disabled={running}
              onClick={exportMarkdown}
            >
              {s.downloadMarkdown}
            </Button>
            <CopyButton
              text={() => toMarkdown(template, board)}
              label={s.copyMarkdown}
              what={s.markdownWhat}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              icon={<Sparkles aria-hidden="true" />}
              onClick={() => {
                setDrafts((current) => ({
                  ...current,
                  [template]: toDraft(sampleBoard(template)),
                }));
                setConfirmClear(false);
              }}
            >
              {s.loadSample}
            </Button>
            <Button
              variant={confirmClear ? 'danger' : 'ghost'}
              icon={<Eraser aria-hidden="true" />}
              disabled={count === 0 && draft.title === ''}
              onClick={clear}
            >
              {confirmClear ? s.confirmClear : s.clear}
            </Button>
          </div>
          <Dropzone
            compact
            paste={false}
            multiple={false}
            accept={runtime?.files?.accept}
            title={s.openMarkdown}
            hint={s.openMarkdownHint}
            onFiles={(files) => void openFile(files)}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
          {job.state === 'running' ? <ProgressBar value={null} label={job.label} /> : null}
          {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
          {job.state === 'done' ? (
            <>
              <p role="status" className="text-sm text-ink-soft">
                {job.message}
              </p>
              {job.overflowed > 0 ? (
                <Notice tone="warn">{s.overflow(job.overflowed)}</Notice>
              ) : null}
            </>
          ) : null}
        </div>
      </Pane>
    </ToolLayout>
  );
}

function SectionCard({
  section,
  notes,
  className,
  focusId,
  onAdd,
  onEdit,
  onMove,
  onRemove,
  onFocused,
}: {
  section: SectionDef;
  notes: Note[];
  className: string | undefined;
  focusId: number | null;
  onFocused: () => void;
  onAdd: () => void;
  onEdit: (id: number, text: string) => void;
  onMove: (index: number, by: number) => void;
  onRemove: (id: number) => void;
}) {
  const headingId = `section-${section.key}`;
  const full = notes.length >= MAX_NOTES;
  return (
    <section
      aria-labelledby={headingId}
      className={cx(
        'flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-3',
        className,
      )}
    >
      <div>
        <h3 id={headingId} className="text-sm font-semibold text-ink">
          {section.heading}
        </h3>
        <p className="text-xs text-ink-faint">{section.hint}</p>
      </div>
      {notes.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {notes.map((note, index) => (
            <li key={note.id} className="rounded-md bg-sunken p-1.5">
              <TextArea
                label={s.note(section.heading, index + 1)}
                hideLabel
                mono={false}
                rows={2}
                maxLength={MAX_NOTE_CHARS}
                value={note.text}
                ref={
                  note.id === focusId
                    ? (element: HTMLTextAreaElement | null) => {
                        element?.focus();
                        onFocused();
                      }
                    : undefined
                }
                onChange={(text) => onEdit(note.id, text)}
              />
              <div className="mt-1 flex justify-end gap-0.5">
                <IconButton
                  label={s.moveUp(section.heading, index + 1)}
                  icon={<ArrowUp aria-hidden="true" />}
                  disabled={index === 0}
                  onClick={() => onMove(index, -1)}
                />
                <IconButton
                  label={s.moveDown(section.heading, index + 1)}
                  icon={<ArrowDown aria-hidden="true" />}
                  disabled={index === notes.length - 1}
                  onClick={() => onMove(index, 1)}
                />
                <IconButton
                  label={s.removeNote(section.heading, index + 1)}
                  icon={<Trash2 aria-hidden="true" />}
                  onClick={() => onRemove(note.id)}
                />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Plus aria-hidden="true" />}
          aria-label={s.addNoteTo(section.heading)}
          disabled={full}
          onClick={onAdd}
        >
          {s.addNote}
        </Button>
        {full ? <span className="text-xs text-ink-faint">{s.sectionFull(MAX_NOTES)}</span> : null}
      </div>
    </section>
  );
}
