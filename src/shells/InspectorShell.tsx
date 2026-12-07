'use client';

import { ClipboardPaste, Eraser, FileIcon, ScanSearch, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readClipboardText } from '@/lib/clipboard';
import type { ToolError } from '@/lib/errors';
import type { Fields, FieldValues } from '@/lib/fields';
import { formatBytes } from '@/lib/format';
import type { Readout as ReadoutData } from '@/lib/readout';
import { code } from '@/lib/strings';
import { limitStrings } from '@/strings/limits';
import { s } from '@/strings/shells/inspector';
import {
  Button,
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  FileName,
  IconButton,
  Notice,
  Pane,
  preloadResultBar,
  ProgressBar,
  ReadoutStatus,
  TextArea,
  toast,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
  useToolTextTarget,
} from '@/ui';
import type * as InspectorOutput from './InspectorOutput';

type InspectorOutputModule = typeof InspectorOutput;

let outputMod: InspectorOutputModule | null = null;
let outputLoading: Promise<InspectorOutputModule | null> | null = null;

function loadInspectorOutput(): Promise<InspectorOutputModule | null> {
  if (outputMod) return Promise.resolve(outputMod);
  outputLoading ??= import('./InspectorOutput').then(
    (mod) => {
      outputMod = mod;
      return mod;
    },
    () => {
      outputLoading = null;
      return null;
    },
  );
  return outputLoading;
}

function preloadInspectorOutput(): void {
  void loadInspectorOutput();
}

type NoFields = Record<never, never>;

export type InspectorSubject = {
  /** Text from the input area. Empty when a file was given instead. */
  text: string;
  /** The chosen file, when the tool accepts files. */
  file: File | null;
};

export type InspectorContext = {
  signal: AbortSignal;
  /** Fraction from 0 to 1, or null when unknown, with an optional status label. */
  progress: (fraction: number | null, label?: string) => void;
};

export type InspectorShellProps<F extends Fields = NoFields> = {
  /**
   * Examines the input and returns a structured readout. Runs on every change
   * after a short pause. Throw a `ToolError` for input that cannot be read.
   */
  inspect: (
    subject: InspectorSubject,
    options: FieldValues<F>,
    context: InspectorContext,
  ) => ReadoutData | Promise<ReadoutData>;
  /** Option fields, as a module-level constant. */
  fields?: F;
  /**
   * Values the options start from instead of their defaults. On a preset
   * route the preset's values are applied on top of these.
   */
  initialValues?: Partial<FieldValues<F>>;
  /**
   * What the tool takes: `text` (default), `file`, or `both` (a text area plus
   * a file drop for the same purpose, such as hashing).
   */
  source?: 'text' | 'file' | 'both';
  input?: {
    label?: string;
    placeholder?: string;
    sample?: string;
    /** Proportional font and spellcheck, for prose. */
    prose?: boolean;
    rows?: number;
  };
  file?: {
    /** Leave it out when meta.ts declares `accepts`: the shell uses that list. */
    accept?: readonly string[];
    title?: string;
    hint?: string;
  };
  /** Title of the results pane. Default "Readout". */
  resultTitle?: string;
  /**
   * The readout as a report that can be saved, copied and shared, in the
   * result bar under it. `filename` is what Save calls the text file (default:
   * the tool's slug and "-report.txt"). `headline` is what the bar says was
   * found, when the tool can say it better than the first figure.
   */
  report?: {
    filename?: string;
    headline?: (readout: ReadoutData, options: FieldValues<F>) => string;
  };
  /** Shown in the results pane before there is any input. */
  emptyHint?: string;
  /** Options placement: `bar` above everything (default) or `side` under the input. */
  optionsPlacement?: 'bar' | 'side';
  /** `split` shows input and readout side by side on desktop; `stack` is one column. */
  layout?: 'split' | 'stack';
  delayMs?: number;
};

const NO_FIELDS: Fields = {};

/**
 * Shell for tools that examine something and report on it: decoders, testers,
 * analysers, metadata viewers. Provides the input area and/or file drop, the
 * options, and a consistent structured readout with loading, empty and error
 * states. Under the readout is the result bar: the readout as a plain-text
 * report to Save, Copy, or Share where the browser has a share sheet.
 *
 * Text over the tool's `limits.maxTextBytes` and a file over
 * `limits.maxInputBytes` are turned away with a message before `inspect` runs.
 */
export function InspectorShell<F extends Fields = NoFields>({
  inspect,
  fields,
  initialValues,
  source = 'text',
  input = {},
  file: fileOptions = {},
  resultTitle = s.resultTitle,
  report = {},
  emptyHint,
  optionsPlacement = 'bar',
  layout = 'split',
  delayMs = 140,
}: InspectorShellProps<F>) {
  const definition = (fields ?? NO_FIELDS) as F;
  const { values, set } = useFieldValues(definition, { initialValues });
  const runtime = useToolRuntime();
  const { checkText, checkFile, warnFile } = useInputLimits();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  // Said of the file being inspected, so it goes when the file does.
  const [warning, setWarning] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ fraction: number | null; label?: string } | null>(
    null,
  );
  const inputTicket = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      inputTicket.current += 1;
    };
  }, []);

  const hasInput = Boolean(file) || text.length > 0;
  const [output, setOutput] = useState<InspectorOutputModule | null>(() => outputMod);
  const [outputFailed, setOutputFailed] = useState(false);
  const [outputAttempt, setOutputAttempt] = useState(0);
  useEffect(() => {
    if (!hasInput || output) return;
    let active = true;
    void loadInspectorOutput().then((mod) => {
      if (!active) return;
      if (mod) {
        setOutput(mod);
        setOutputFailed(false);
      } else {
        setOutputFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [hasInput, output, outputAttempt]);

  // "Try again" bumps this, so the same input and options are inspected once more.
  const [attempt, setAttempt] = useState(0);
  const job = useMemo(() => ({ text, file, values, attempt }), [text, file, values, attempt]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.file && !current.text) return null;
      try {
        return await inspect(
          { text: current.file ? '' : current.text, file: current.file },
          current.values,
          {
            signal,
            progress: (fraction, label) => {
              if (!signal.aborted) setProgress({ fraction, label });
            },
          },
        );
      } finally {
        if (!signal.aborted) setProgress(null);
      }
    },
    delayMs,
  );

  const readout = outcome?.ok ? outcome.value : null;
  const error = refusal ?? (outcome && !outcome.ok ? outcome.error : undefined);
  const shown = error === undefined || error === null ? (hasInput ? readout : null) : null;
  const slug = runtime?.id.split('/').pop();
  const reportName = report.filename ?? (slug ? code`${slug}-report.txt` : code`report.txt`);
  const firstFigure = shown?.sections.find((section) => section.kind === 'stats')?.stats[0];
  const headline = !shown
    ? ''
    : report.headline
      ? report.headline(shown, values)
      : firstFigure
        ? s.headline(firstFigure.label, firstFigure.value)
        : s.reportReady;
  const hasFields = Boolean(fields && Object.keys(fields).length > 0);
  const inputLabel = input.label ?? s.inputLabel;
  const options = hasFields ? (
    <FieldsForm
      fields={definition}
      values={values}
      onChange={set}
      layout={optionsPlacement === 'bar' ? 'row' : 'stack'}
    />
  ) : null;

  /** Takes new text unless it is over the tool's limit, and says so when it is. */
  function takeText(next: string) {
    inputTicket.current += 1;
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setText(next);
    if (next) {
      setFile(null);
      setWarning(null);
      if (outputFailed) {
        setOutputFailed(false);
        setOutputAttempt((count) => count + 1);
      }
      // Input is in: fetch the readout view and result bar now.
      preloadInspectorOutput();
      preloadResultBar();
    } else if (outputFailed) {
      setOutputFailed(false);
    }
  }

  /** Takes a file unless it is over the tool's limit. Decided from its size alone. */
  function takeFile(next: File) {
    inputTicket.current += 1;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setText('');
    setFile(next);
    setWarning(warnFile(next));
    if (outputFailed) {
      setOutputFailed(false);
      setOutputAttempt((count) => count + 1);
    }
    preloadInspectorOutput();
    preloadResultBar();
  }

  async function paste() {
    const ticket = (inputTicket.current += 1);
    const clip = await readClipboardText();
    if (!mounted.current || inputTicket.current !== ticket) return;
    if (clip === null) toast(s.pasteBlocked);
    else takeText(clip);
  }

  // Text pasted on the page outside a field, or handed over from the file
  // launcher. Files reach the Dropzone below the same way.
  useToolTextTarget(takeText, source !== 'file');

  return (
    <ToolLayout>
      {options && optionsPlacement === 'bar' ? <Card className="py-3">{options}</Card> : null}

      <div
        className={
          layout === 'split'
            ? 'grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start'
            : 'flex flex-col gap-4'
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          {source !== 'file' ? (
            <Pane
              title={inputLabel}
              flush
              actions={
                <>
                  {input.sample ? (
                    <IconButton
                      label={s.loadSample}
                      caption={s.sample}
                      icon={<Sparkles aria-hidden="true" />}
                      onClick={() => {
                        setFile(null);
                        takeText(input.sample ?? '');
                      }}
                    />
                  ) : null}
                  <IconButton
                    label={s.paste}
                    caption={s.pasteWord}
                    icon={<ClipboardPaste aria-hidden="true" />}
                    onClick={paste}
                  />
                  <IconButton
                    label={s.clear}
                    caption={s.clearWord}
                    icon={<Eraser aria-hidden="true" />}
                    disabled={!text}
                    onClick={() => takeText('')}
                  />
                </>
              }
            >
              <TextArea
                label={inputLabel}
                hideLabel
                bare
                mono={!input.prose}
                rows={input.rows ?? 9}
                value={text}
                onChange={takeText}
                onPaste={(event) => {
                  // Measured before the browser inserts it, so a paste that is
                  // too large never reaches the text area at all.
                  const tooLarge = checkText(event.clipboardData.getData('text/plain'));
                  if (!tooLarge) return;
                  event.preventDefault();
                  setRefusal(tooLarge);
                }}
                placeholder={input.placeholder ?? s.inputPlaceholder}
                className="resize-y!"
              />
            </Pane>
          ) : null}

          {source !== 'text' ? (
            file ? (
              <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
                <FileIcon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                <div className="min-w-0 flex-1">
                  <FileName name={file.name} className="text-sm font-medium text-ink" />
                  <p className="font-mono text-xs text-ink-faint tabular">
                    {formatBytes(file.size)}
                  </p>
                </div>
                <IconButton
                  label={s.removeFile(file.name)}
                  icon={<X aria-hidden="true" />}
                  onClick={() => {
                    inputTicket.current += 1;
                    setFile(null);
                    setRefusal(null);
                    setWarning(null);
                  }}
                />
              </div>
            ) : (
              <Dropzone
                accept={fileOptions.accept ?? runtime?.files?.accept}
                multiple={false}
                compact={source === 'both'}
                title={fileOptions.title ?? (source === 'both' ? s.orChooseFile : undefined)}
                hint={fileOptions.hint}
                onDragEnter={preloadInspectorOutput}
                onFiles={([next]) => {
                  if (next) takeFile(next);
                }}
              />
            )
          ) : null}

          {options && optionsPlacement === 'side' ? (
            <Pane title={s.optionsTitle}>{options}</Pane>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={resultTitle}>
            {pending && hasInput && progress ? (
              <div className="mb-4 flex items-center gap-3">
                <ProgressBar value={progress.fraction} label={s.progress} />
                <span className="shrink-0 text-xs text-ink-faint">
                  {progress.label ?? s.working}
                </span>
              </div>
            ) : null}
            {warning && file ? (
              <Notice tone="warn" role="status" title={limitStrings.warningTitle} className="mb-4">
                {warning}
              </Notice>
            ) : null}
            {/* Mounted from the start, so the first verdict replacing the empty state is heard. */}
            <ReadoutStatus
              summary={
                (error === undefined || error === null) && hasInput ? readout?.summary : undefined
              }
            />
            {error !== undefined && error !== null ? (
              <ErrorNotice error={error} onRetry={() => setAttempt((count) => count + 1)} />
            ) : readout && hasInput ? (
              output ? (
                <output.InspectorReadout data={readout} />
              ) : outputFailed ? (
                <Notice
                  tone="warn"
                  role="alert"
                  title={s.outputLoadFailed}
                  actions={
                    <Button
                      size="md"
                      className="max-sm:h-11 pointer-coarse:h-11"
                      onClick={() => {
                        setOutputFailed(false);
                        setOutputAttempt((count) => count + 1);
                      }}
                    >
                      {s.tryAgain}
                    </Button>
                  }
                >
                  {s.outputLoadFailedDetail}
                </Notice>
              ) : null
            ) : (
              <EmptyState icon={<ScanSearch aria-hidden="true" />} title={s.emptyTitle}>
                {emptyHint ?? s.emptyHint}
              </EmptyState>
            )}
          </Pane>

          {shown && output ? (
            <output.InspectorReportBar
              shown={shown}
              headline={headline}
              reportName={reportName}
              next={runtime?.next}
            />
          ) : null}
        </div>
      </div>
    </ToolLayout>
  );
}
