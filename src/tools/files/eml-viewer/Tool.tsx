'use client';

import { Mail, Sparkles, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { EmailMessage, MailboxEntry } from '@/engines/email-message';
import { isAbortError } from '@/lib/errors';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { EmailWorkerApi } from './email.worker';
import type { Opened as OpenedFile } from './logic';
import type { Selection } from './MailboxView';
import { fields } from './options';
import { s } from './strings';

/*
 * No shell lets a person pick one message out of a mailbox and read it, show
 * sanitised HTML and save attachments, so this tool is composed from the UI
 * kit. Reading happens in a worker: a mailbox is split a chunk at a time and
 * only the message a person opens is parsed. The `.msg` reader is loaded only
 * when an Outlook file (or its sample) arrives. The `source` field is a
 * starting value, not a control: it picks the sample and the words around the
 * drop zone to match what the page takes (a preset narrows that to .msg).
 */

const worker = createWorkerClient<EmailWorkerApi>(
  () => new Worker(new URL('./email.worker.ts', import.meta.url), { type: 'module' }),
);

const LazyMessageView = lazy(() =>
  import('./MessageView').then((mod) => ({ default: mod.MessageView })),
);
const LazyMailboxView = lazy(() =>
  import('./MailboxView').then((mod) => ({ default: mod.MailboxView })),
);

type Opened = { file: Blob; name: string; warning: string | null } & (
  { kind: 'message'; message: EmailMessage } | { kind: 'mailbox'; entries: MailboxEntry[] }
);

type Busy = { label: string; fraction: number | null };

export default function EmlViewer() {
  const runtime = useToolRuntime();
  const { values } = useFieldValues(fields);
  const outlook = values.source === 'outlook';
  const { checkFile, warnFile } = useInputLimits();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const job = useRef<AbortController | null>(null);
  const entryJob = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const messageHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      job.current?.abort();
      job.current = null;
      entryJob.current?.abort();
      entryJob.current = null;
    };
  }, []);

  function stopAll() {
    job.current?.abort();
    job.current = null;
    entryJob.current?.abort();
    entryJob.current = null;
  }

  async function open(file: Blob, name: string, sample?: 'outlook') {
    const refusal = checkFile({ name, size: file.size });
    if (refusal) {
      stopAll();
      setOpened(null);
      setSelection(null);
      setError(refusal);
      return;
    }
    stopAll();
    const controller = new AbortController();
    job.current = controller;
    setOpened(null);
    setSelection(null);
    setError(null);
    setAnnouncement('');
    setBusy({ label: s.reading, fraction: null });
    try {
      const result = await worker.run<OpenedFile>(
        (api) =>
          sample === 'outlook'
            ? api.outlookSample()
            : api.open(
                file,
                workerCallback((fraction: number) => {
                  if (!controller.signal.aborted && mounted.current)
                    setBusy({ label: s.readingMailbox(Math.round(fraction * 100)), fraction });
                }),
              ),
        controller.signal,
      );
      if (controller.signal.aborted || !mounted.current) return;
      setOpened({ file, name, warning: warnFile({ name, size: file.size }), ...result });
      setAnnouncement(
        result.kind === 'mailbox'
          ? s.messagesFound(result.entries.length)
          : s.opened(result.message.subject?.trim() || s.noSubject),
      );
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught) && mounted.current) setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        if (mounted.current) setBusy(null);
      }
    }
  }

  async function openEntry(entry: MailboxEntry) {
    if (!opened || opened.kind !== 'mailbox') return;
    entryJob.current?.abort();
    const controller = new AbortController();
    entryJob.current = controller;
    setSelection({ entry, status: 'loading' });
    try {
      const message = await worker.run(
        (api) => api.openEntry(opened.file, entry.start, entry.end),
        controller.signal,
      );
      if (controller.signal.aborted || !mounted.current) return;
      setSelection({ entry, status: 'ready', message });
      setAnnouncement(s.opened(message.subject?.trim() || s.noSubject));
      // The new message's heading takes the focus once it is drawn.
      window.requestAnimationFrame(() => messageHeading.current?.focus());
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught) || !mounted.current) return;
      setSelection({ entry, status: 'error', error: caught });
    } finally {
      if (entryJob.current === controller) entryJob.current = null;
    }
  }

  function cancel() {
    stopAll();
    setBusy(null);
  }

  function close() {
    stopAll();
    setOpened(null);
    setSelection(null);
    setError(null);
    setBusy(null);
    setAnnouncement('');
  }

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(opened)}
        title={outlook ? s.outlookDropTitle : s.dropTitle}
        hint={outlook ? s.outlookDropHint : s.dropHint}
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
          onClick={() =>
            void (outlook
              ? open(new Blob([]), s.outlookSampleName, 'outlook')
              : open(new Blob([s.sampleMessage], { type: 'message/rfc822' }), s.sampleName))
          }
        >
          {s.loadSample}
        </Button>
        {opened ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={close}>
            {s.clear}
          </Button>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {busy ? (
        <div className="flex items-center gap-3">
          <ProgressBar value={busy.fraction} label={busy.label} className="flex-1" />
          <Button size="sm" onClick={cancel}>
            {s.cancel}
          </Button>
        </div>
      ) : null}
      {opened?.warning ? <Notice tone="warn">{opened.warning}</Notice> : null}

      {!opened && !busy && !error ? (
        <Pane title={s.message}>
          <EmptyState icon={<Mail aria-hidden="true" />} title={s.emptyTitle}>
            {outlook ? s.outlookEmptyText : s.emptyText}
          </EmptyState>
        </Pane>
      ) : null}

      {opened?.kind === 'message' ? (
        <Suspense fallback={<ProgressBar label={s.openingMessage} />}>
          <LazyMessageView message={opened.message} fileName={opened.name} />
        </Suspense>
      ) : null}

      {opened?.kind === 'mailbox' ? (
        <Suspense fallback={<ProgressBar label={s.openingMessage} />}>
          <LazyMailboxView
            key={opened.name}
            entries={opened.entries}
            fileName={opened.name}
            selection={selection}
            headingRef={messageHeading}
            onOpenEntry={(entry) => void openEntry(entry)}
          />
        </Suspense>
      ) : null}
    </ToolLayout>
  );
}
