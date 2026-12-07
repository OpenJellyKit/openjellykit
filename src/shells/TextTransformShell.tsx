'use client';

import { ArrowLeftRight, ClipboardPaste, Eraser, FileUp, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { readClipboardText } from '@/lib/clipboard';
import { ToolError } from '@/lib/errors';
import type { Fields, FieldValues } from '@/lib/fields';
import { filesFromDataTransfer } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Tone } from '@/lib/readout';
import { textStats } from '@/lib/text';
import { limitStrings } from '@/strings/limits';
import { s } from '@/strings/shells/text';
import {
  Card,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  StandingResult,
  Notice,
  Pane,
  preloadResultBar,
  TextArea,
  toast,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolFileTarget,
  useToolRuntime,
  useToolTextTarget,
} from '@/ui';

export type TextTransformOutput =
  | string
  | {
      output: string;
      /** A remark shown under the panes: a warning, a count, a tip. */
      notice?: { tone: Tone; text: string };
    };

type NoFields = Record<never, never>;

export type TextTransformShellProps<F extends Fields = NoFields> = {
  /**
   * Turns input text into output text. Runs on every change, after a short
   * pause. Throw a `ToolError` to show a friendly message instead of output.
   * May be async; stale results are discarded automatically.
   */
  transform: (
    input: string,
    options: FieldValues<F>,
    signal: AbortSignal,
  ) => TextTransformOutput | Promise<TextTransformOutput>;
  /** Option fields, as a module-level constant. */
  fields?: F;
  /**
   * Values the options start from instead of their defaults. On a preset
   * route the preset's values are applied on top of these.
   */
  initialValues?: Partial<FieldValues<F>>;
  /** Example input loaded by the "Sample" button. Strongly recommended. */
  sample?: string;
  input?: {
    label?: string;
    placeholder?: string;
    /**
     * File types the "Open file" button offers, e.g. ['.json']. Leave it out
     * when meta.ts declares `accepts`: the shell uses that list.
     */
    accept?: readonly string[];
    /** Proportional font and spellcheck, for prose rather than code. */
    prose?: boolean;
  };
  output?: {
    label?: string;
    /** Download file name, or a function of the options. */
    filename?: string | ((options: FieldValues<F>) => string);
    mime?: string;
    prose?: boolean;
    /**
     * What was done, as the result bar's headline: "Decoded", "Formatted". A
     * string, or a function of the options. Default "Done".
     */
    headline?: string | ((options: FieldValues<F>) => string);
  };
  /**
   * Enables the swap button for reversible tools (encode/decode). Called with
   * the current options; returns the options to switch to once the output has
   * been moved into the input.
   */
  swap?: (options: FieldValues<F>) => Partial<FieldValues<F>>;
  /** Call `transform` even when the input is empty. Default false. */
  runOnEmpty?: boolean;
  /** Pause after typing before transforming, in ms. Default 120. */
  delayMs?: number;
};

const NO_FIELDS: Fields = {};

function StatLine({ text }: { text: string }) {
  const stats = useMemo(() => textStats(text), [text]);
  return (
    <>
      <span>{s.chars(stats.chars)}</span>
      <span>{formatBytes(stats.bytes)}</span>
      <span>{s.lines(stats.lines)}</span>
    </>
  );
}

/**
 * Shell for tools that turn text into text: formatters, encoders, converters,
 * cleaners. Provides the two panes, live output, options, sample input, file
 * open, paste, swap, character/byte/line counts, and under the output the
 * result bar: Save, Copy, and Share where the browser has a share sheet.
 *
 * Input over the tool's `limits.maxTextBytes` is turned away with a message,
 * however it arrives, before `transform` ever sees it.
 */
export function TextTransformShell<F extends Fields = NoFields>({
  transform,
  fields,
  initialValues,
  sample,
  input = {},
  output = {},
  swap,
  runOnEmpty = false,
  delayMs = 120,
}: TextTransformShellProps<F>) {
  const definition = (fields ?? NO_FIELDS) as F;
  const { values, set, patch } = useFieldValues(definition, { initialValues });
  const runtime = useToolRuntime();
  const { checkText, checkTextFile, warnFile } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  // Said of an opened file, so it goes when other text replaces it.
  const [warning, setWarning] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadTicket = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadTicket.current += 1;
    };
  }, []);

  const job = useMemo(() => ({ text, values }), [text, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.text && !runOnEmpty) return { output: '' };
      const result = await transform(current.text, current.values, signal);
      return typeof result === 'string' ? { output: result } : result;
    },
    delayMs,
  );

  const result = outcome?.ok ? outcome.value : undefined;
  const error = outcome && !outcome.ok ? outcome.error : undefined;
  const outputText = result?.output ?? '';
  const statsInput = useDebouncedValue(text, 250);

  /**
   * Takes new input unless it is over the tool's limit, and says so when it
   * is. Returns whether the text was taken.
   */
  function take(next: string): boolean {
    loadTicket.current += 1;
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return false;
    setText(next);
    setWarning(null);
    // Input is in: output is likely, so the bar that will hold it is fetched now.
    if (next) preloadResultBar();
    return true;
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    const ticket = (loadTicket.current += 1);
    // Decided from the size alone: a file that is too large is never read.
    const tooLarge = checkTextFile(file);
    if (tooLarge) {
      setRefusal(tooLarge);
      return;
    }
    try {
      const content = await file.text();
      if (loadTicket.current !== ticket || !mounted.current) return;
      if (take(content)) setWarning(warnFile(file));
    } catch {
      if (loadTicket.current !== ticket || !mounted.current) return;
      setRefusal(new ToolError(s.fileUnreadable(file.name)));
    }
  }

  function onDrop(event: DragEvent) {
    const [file] = filesFromDataTransfer(event.dataTransfer);
    if (!file) return;
    event.preventDefault();
    setDragging(false);
    void loadFile(file);
  }

  async function paste() {
    const ticket = (loadTicket.current += 1);
    const clip = await readClipboardText();
    if (loadTicket.current !== ticket || !mounted.current) return;
    if (clip === null) toast(s.pasteBlocked);
    else take(clip);
  }

  function doSwap() {
    if (!swap || !outputText) return;
    // All or nothing: reversed options with the old input would run that input
    // the other way, while the refusal says nothing was changed.
    if (take(outputText)) patch(swap(values));
  }

  const filename =
    typeof output.filename === 'function'
      ? output.filename(values)
      : (output.filename ?? 'output.txt');
  const inputLabel = input.label ?? s.inputLabel;
  const outputLabel = output.label ?? s.outputLabel;
  const accept = input.accept ?? runtime?.files?.accept;
  const headline =
    typeof output.headline === 'function' ? output.headline(values) : (output.headline ?? s.done);

  // Text and files given to the page rather than to the input come here too:
  // pasted outside a field, dropped beside the panes, or handed over from the
  // file launcher. Files only when the tool says which it reads, because this
  // input would otherwise open any file at all as text.
  useToolTextTarget(take);
  useToolFileTarget({
    accept,
    multiple: false,
    disabled: !accept || accept.length === 0,
    receive: ([file]) => void loadFile(file),
  });

  return (
    <ToolLayout>
      {fields && Object.keys(fields).length > 0 ? (
        <Card className="py-3">
          <FieldsForm fields={definition} values={values} onChange={set} layout="row" />
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
              setDragging(true);
            }
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          data-dropzone=""
          className="min-w-0"
        >
          <Pane
            title={inputLabel}
            flush
            className={dragging ? 'border-accent ring-2 ring-accent/30' : undefined}
            actions={
              <>
                {sample ? (
                  <IconButton
                    label={s.loadSample}
                    caption={s.sample}
                    icon={<Sparkles aria-hidden="true" />}
                    onClick={() => take(sample)}
                  />
                ) : null}
                <IconButton
                  label={s.paste}
                  caption={s.pasteWord}
                  icon={<ClipboardPaste aria-hidden="true" />}
                  onClick={paste}
                />
                <IconButton
                  label={s.openFile}
                  caption={s.openWord}
                  icon={<FileUp aria-hidden="true" />}
                  onClick={() => fileInput.current?.click()}
                />
                <IconButton
                  label={s.clear}
                  caption={s.clearWord}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={!text}
                  onClick={() => take('')}
                />
              </>
            }
            footer={<StatLine text={statsInput} />}
          >
            <TextArea
              label={inputLabel}
              hideLabel
              bare
              mono={!input.prose}
              value={text}
              onChange={take}
              onPaste={(event) => {
                // Measured before the browser inserts it, so a paste that is
                // too large never reaches the text area at all.
                const tooLarge = checkText(event.clipboardData.getData('text/plain'));
                if (!tooLarge) return;
                event.preventDefault();
                loadTicket.current += 1;
                setRefusal(tooLarge);
              }}
              placeholder={input.placeholder ?? s.inputPlaceholder}
              className="h-64 lg:h-[26rem]"
            />
            <input
              ref={fileInput}
              type="file"
              hidden
              accept={accept && accept.length > 0 ? accept.join(',') : undefined}
              onChange={(event) => {
                void loadFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={outputLabel}
            flush
            // On wide screens the pane gives up height to the result bar under
            // it, so both columns still end on one line.
            className="lg:min-h-56 lg:flex-1"
            bodyClassName="relative"
            actions={
              swap ? (
                <IconButton
                  label={s.swap}
                  icon={<ArrowLeftRight aria-hidden="true" />}
                  disabled={!outputText}
                  onClick={doSwap}
                />
              ) : undefined
            }
            footer={
              <>
                <StatLine text={outputText} />
                {pending && text ? <span className="text-accent-text">{s.working}</span> : null}
              </>
            }
          >
            <div className="h-64 lg:absolute lg:inset-0 lg:h-auto">
              {error !== undefined ? (
                <div className="p-3">
                  <ErrorNotice error={error} />
                </div>
              ) : (
                <TextArea
                  label={outputLabel}
                  hideLabel
                  bare
                  readOnly
                  mono={!output.prose}
                  value={outputText}
                  placeholder={s.outputPlaceholder}
                  className="h-full"
                />
              )}
            </div>
          </Pane>

          {outputText ? (
            <LazyResultBar
              status="done"
              label={s.resultBar}
              headline={headline}
              text={{
                value: outputText,
                filename,
                mime: output.mime,
                copyLabel: s.copyNamed(outputLabel),
              }}
              next={runtime?.next}
              // Output that was there on arrival (a tool that runs on empty
              // input) has these until the bar's code is fetched.
              fallback={
                <StandingResult headline={headline} name={filename}>
                  <DownloadButton
                    filename={filename}
                    content={outputText}
                    type={output.mime}
                    label={s.save}
                    variant="primary"
                    size="lg"
                  />
                  <CopyButton text={outputText} label={s.copy} size="lg" />
                </StandingResult>
              }
            />
          ) : null}
        </div>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      {warning ? (
        <Notice tone="warn" role="status" title={limitStrings.warningTitle}>
          {warning}
        </Notice>
      ) : null}

      {result?.notice ? (
        <Notice tone={result.notice.tone} role="status">
          {result.notice.text}
        </Notice>
      ) : null}
    </ToolLayout>
  );
}
