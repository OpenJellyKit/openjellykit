'use client';

import { AlertTriangle, Download, FolderOpen, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { withTimeoutSignal } from '@/lib/abort';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import { downloadBlob, zipFiles } from '@/lib/download';
import { createWorkerClient } from '@/lib/worker';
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
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import {
  compileFind,
  renameSteps,
  sampleSources,
  type PlannedName,
  type RenamePlan,
  type SourceFile,
} from './logic';
import { fields } from './options';
import type { RenameWorkerApi } from './rename.worker';
import { s } from './strings';

/*
 * The point of this tool is to see every new name before committing to it,
 * which no shell offers, so it is composed from the UI kit. The plan is
 * worked out in a worker with a time limit, because a regular expression the
 * person writes can run for ever.
 */

const worker = createWorkerClient<RenameWorkerApi>(
  () => new Worker(new URL('./rename.worker.ts', import.meta.url), { type: 'module' }),
);

const TIME_LIMIT_MS = 2000;
const SHOWN_ROWS = 500;

/** The parts of the File System Access API this tool uses. Only Chromium-based browsers have them. */
type FileHandle = {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  move?: (name: string) => Promise<void>;
};
type DirectoryHandle = {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<FileHandle | { kind: 'directory'; name: string }>;
};
type DirectoryPicker = (options: { mode: 'readwrite' }) => Promise<DirectoryHandle>;

function directoryPicker(): DirectoryPicker | null {
  if (typeof window === 'undefined') return null;
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
  return typeof picker === 'function' ? picker.bind(window) : null;
}

type Source = SourceFile & { file: Blob; handle: FileHandle | null };

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default function BatchFileRename() {
  const runtime = useToolRuntime();
  const { values, set } = useFieldValues(fields);
  const { admit, limits } = useInputLimits();
  const [sources, setSources] = useState<Source[]>([]);
  const [folder, setFolder] = useState<DirectoryHandle | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<{
    label: string;
    value: number | null;
    cancel?: () => void;
  } | null>(null);
  const zipJob = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const picker = useMemo(() => directoryPicker(), []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      zipJob.current?.abort();
      zipJob.current = null;
    };
  }, []);

  const job = useMemo(
    () => ({
      files: sources.map(({ name, lastModified }) => ({ name, lastModified })),
      values,
    }),
    [sources, values],
  );
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal): Promise<RenamePlan | null> => {
      if (current.files.length === 0) return null;
      // A syntax error is caught here, where its detail survives.
      compileFind(current.values);
      const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
      try {
        return await worker.run(
          (api) => api.planRenames(current.files, current.values, Date.now()),
          limit,
        );
      } catch (error) {
        if (limit.aborted && !signal.aborted) {
          throw new ToolError(s.regexTooSlow, { detail: s.regexTooSlowDetail });
        }
        throw error;
      } finally {
        dispose();
      }
    },
    150,
  );
  const plan = outcome?.ok ? outcome.value : null;
  const planError = outcome && !outcome.ok ? outcome.error : null;

  function reset() {
    zipJob.current?.abort();
    zipJob.current = null;
    setSources([]);
    setFolder(null);
    setNotices([]);
    setFailure(null);
    setDone(null);
  }

  function addFiles(incoming: File[]) {
    // Files from a folder and loose files are not mixed: renaming in place works on the folder alone.
    const held = folder ? [] : sources;
    const intake = admit(incoming, {
      count: held.length,
      bytes: held.reduce((sum, item) => sum + item.file.size, 0),
    });
    setFolder(null);
    setFailure(null);
    setDone(null);
    setNotices([...intake.refused, ...intake.warnings]);
    setSources([
      ...held,
      ...intake.accepted.map((file) => ({
        name: file.name,
        lastModified: file.lastModified,
        file,
        handle: null,
      })),
    ]);
  }

  async function listFolder(directory: DirectoryHandle): Promise<Source[]> {
    const listed: Source[] = [];
    for await (const entry of directory.values()) {
      if (entry.kind !== 'file') continue;
      if (listed.length >= limits.maxFiles) {
        throw new ToolError(s.folderTooBig(formatNumber(limits.maxFiles)));
      }
      const file = await entry.getFile();
      listed.push({ name: entry.name, lastModified: file.lastModified, file, handle: entry });
    }
    return listed.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function chooseFolder() {
    if (!picker) return;
    setFailure(null);
    setDone(null);
    try {
      const directory = await picker({ mode: 'readwrite' });
      const listed = await listFolder(directory);
      if (!mounted.current) return;
      setNotices([]);
      setFolder(directory);
      setSources(listed);
    } catch (error) {
      if (!mounted.current || isAbortError(error)) return;
      setFailure(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? new ToolError(s.permissionDenied)
          : error,
      );
    }
  }

  function loadSample() {
    setFolder(null);
    setFailure(null);
    setDone(null);
    setNotices([]);
    setSources(
      sampleSources().map((item) => ({
        ...item,
        file: new File([s.sampleContent(item.name)], item.name, {
          type: 'text/plain',
          lastModified: item.lastModified,
        }),
        handle: null,
      })),
    );
  }

  async function downloadRenamed(current: RenamePlan) {
    const total = current.items.reduce(
      (sum, item) => sum + (sources[item.index]?.file.size ?? 0),
      0,
    );
    if (limits.maxTotalBytes !== null && total > limits.maxTotalBytes) {
      setFailure(
        new ToolError(s.tooLargeToZip(formatBytes(total), formatBytes(limits.maxTotalBytes))),
      );
      return;
    }
    zipJob.current?.abort();
    const controller = new AbortController();
    zipJob.current = controller;
    setFailure(null);
    setDone(null);
    setBusy({ label: s.zipping, value: null, cancel: () => controller.abort() });
    try {
      const outputs = current.items.flatMap((item) => {
        const source = sources[item.index];
        return source ? [{ name: item.to, blob: source.file }] : [];
      });
      const blob = await zipFiles(outputs, { signal: controller.signal });
      if (mounted.current && !controller.signal.aborted) downloadBlob(blob, s.zipName);
    } catch (error) {
      if (mounted.current && !isAbortError(error) && !controller.signal.aborted) {
        setFailure(error);
      }
    } finally {
      if (zipJob.current === controller) {
        zipJob.current = null;
        if (mounted.current) setBusy(null);
      }
    }
  }

  async function renameInFolder(current: RenamePlan) {
    if (!folder) return;
    const steps = renameSteps(current.items, randomToken());
    if (steps.length === 0) {
      setDone(s.nothingToRename);
      return;
    }
    // Keyed by exact name: on a case-sensitive folder "A.txt" and "a.txt" are two files.
    const handles = new Map<string, FileHandle>();
    for (const source of sources) if (source.handle) handles.set(source.name, source.handle);
    if (![...handles.values()].every((handle) => typeof handle.move === 'function')) {
      setFailure(new ToolError(s.cannotMove));
      return;
    }
    setFailure(null);
    setDone(null);
    const renamed = new Set<string>();
    let completed = 0;
    try {
      for (const step of steps) {
        if (mounted.current) {
          setBusy({ label: s.renaming(completed, steps.length), value: completed / steps.length });
        }
        const handle = handles.get(step.from);
        if (!handle?.move) throw new ToolError(s.renameFailed(step.from, renamed.size));
        try {
          await handle.move(step.to);
        } catch {
          throw new ToolError(s.renameFailed(step.from, renamed.size), {
            detail: s.renameFailedDetail,
          });
        }
        handles.delete(step.from);
        handles.set(step.to, handle);
        completed += 1;
        if (!step.to.startsWith('.rename-')) renamed.add(step.to);
      }
      if (mounted.current) setDone(s.renamedDone(renamed.size));
    } catch (error) {
      if (mounted.current) setFailure(error);
    } finally {
      if (mounted.current) {
        setBusy(null);
        // Show the folder as it now is, whatever happened.
        try {
          const listed = await listFolder(folder);
          if (mounted.current) setSources(listed);
        } catch (error) {
          if (mounted.current) setFailure(error);
        }
      }
    }
  }

  const blocked = plan ? plan.blocked > 0 : true;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        compact={sources.length > 0}
        title={s.dropTitle}
        hint={s.dropHint}
        onFiles={addFiles}
      />
      <div className="flex flex-wrap items-center gap-2">
        {picker ? (
          <Button
            size="sm"
            icon={<FolderOpen aria-hidden="true" />}
            onClick={() => void chooseFolder()}
          >
            {s.chooseFolder}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles aria-hidden="true" />}
          onClick={loadSample}
        >
          {s.loadSample}
        </Button>
        {sources.length > 0 ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={reset}>
            {s.clear}
          </Button>
        ) : null}
      </div>
      {picker ? null : <p className="text-sm text-ink-soft">{s.folderUnsupported}</p>}
      {notices.map((text) => (
        <Notice key={text} tone="warn">
          {text}
        </Notice>
      ))}

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-ink">{s.options}</h2>
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Card>

      {failure ? <ErrorNotice error={failure} /> : null}
      {planError ? <ErrorNotice error={planError} /> : null}
      {done ? (
        <Notice tone="ok" role="status">
          {done}
        </Notice>
      ) : null}

      <Pane
        title={s.previewTitle}
        flush
        footer={
          plan && plan.items.length > SHOWN_ROWS
            ? s.shownOf(SHOWN_ROWS, plan.items.length)
            : folder
              ? s.folderFrom(folder.name)
              : null
        }
      >
        {sources.length === 0 ? (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        ) : (
          <>
            <div className="space-y-2 border-b border-line p-3" role="status">
              {plan ? (
                <p className="text-sm text-ink">{s.summary(plan.changed, plan.items.length)}</p>
              ) : null}
              {plan && plan.blocked > 0 ? (
                <p className="text-sm text-danger">{s.problems(plan.blocked)}</p>
              ) : null}
            </div>
            {pending && !plan ? <ProgressBar label={s.previewTitle} className="m-3" /> : null}
            {plan ? <PlanTable items={plan.items.slice(0, SHOWN_ROWS)} /> : null}
            <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
              {busy ? (
                <>
                  <ProgressBar value={busy.value} label={busy.label} className="min-w-40 flex-1" />
                  {busy.cancel ? (
                    <Button size="sm" onClick={busy.cancel}>
                      {s.cancel}
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  <Button
                    variant="primary"
                    icon={<Download aria-hidden="true" />}
                    disabled={!plan || blocked || pending}
                    onClick={() => plan && void downloadRenamed(plan)}
                  >
                    {s.downloadZip}
                  </Button>
                  {folder ? (
                    <Button
                      disabled={!plan || blocked || pending || plan.changed === 0}
                      onClick={() => plan && void renameInFolder(plan)}
                    >
                      {s.renameInFolder(plan?.changed ?? 0)}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </Pane>
    </ToolLayout>
  );
}

function status(item: PlannedName): { text: string; problem: boolean } {
  if (item.problem) return { text: item.problem, problem: true };
  if (item.duplicate) return { text: s.statusDuplicate, problem: true };
  return { text: item.to === item.from ? s.statusSame : s.statusRenamed, problem: false };
}

function PlanTable({ items }: { items: PlannedName[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-sunken text-left text-xs text-ink-soft">
          <tr>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {s.colNumber}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colFrom}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colTo}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colStatus}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, position) => {
            const state = status(item);
            return (
              <tr key={item.index} className="border-t border-line align-top">
                <td className="px-3 py-1.5 text-right text-ink-soft tabular-nums">
                  {position + 1}
                </td>
                <td className="px-3 py-1.5 break-all text-ink-soft">{item.from}</td>
                <th
                  scope="row"
                  className={
                    item.to === item.from
                      ? 'px-3 py-1.5 text-left font-normal break-all text-ink-soft'
                      : 'px-3 py-1.5 text-left font-medium break-all text-ink'
                  }
                >
                  {item.to}
                </th>
                <td
                  className={
                    state.problem ? 'px-3 py-1.5 text-danger' : 'px-3 py-1.5 text-ink-soft'
                  }
                >
                  <span className="inline-flex items-start gap-1">
                    {state.problem ? (
                      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    ) : null}
                    {state.text}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
