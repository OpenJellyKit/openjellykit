'use client';

import {
  ArrowDown,
  ArrowUp,
  Dices,
  Eraser,
  ListPlus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  getOperation,
  hasSecrets,
  isUtf8,
  paramApplies,
  randomParamHex,
  type ByteView,
  type Operation,
  type ParamSpec,
  type ParamValue,
  type RecipeRun,
  type RunProgress,
  type StepResult,
  type ViewedBytes,
} from '@/engines/byte-recipe';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { formatBytes, formatNumber } from '@/lib/format';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Badge,
  Button,
  Card,
  CopyButton,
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
  ReadoutStatus,
  Select,
  TextArea,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  addStep,
  canCopy,
  copyableResult,
  loadRecipe,
  MAX_COPY_CHARS,
  moveStep,
  pickerOptions,
  recipeJson,
  removeStep,
  resultFileName,
  resultPreview,
  sampleSteps,
  setEnabled,
  setParam,
  stepPreview,
  summarize,
  toRecipe,
  type EditorStep,
} from './logic';
import { fields } from './options';
import type { RecipeWorkerApi } from './recipe.worker';
import { s } from './strings';

/*
 * The steps are a list the person builds, which no shell's fixed fields can
 * hold, so this tool is composed from the UI kit like text/text-diff. It does
 * for itself what a shell would: options through useFieldValues (kept out of
 * the address, since the page holds keys), every way in through the limits in
 * meta.ts, and the empty, running, cancelled and error states.
 *
 * Recipes run in a worker: a step can take seconds (PBKDF2, a large file) and
 * Cancel must be able to stop it.
 */

const worker = createWorkerClient<RecipeWorkerApi>(
  () => new Worker(new URL('./recipe.worker.ts', import.meta.url), { type: 'module' }),
);

const PICKER = pickerOptions();
// Typing settles before a run starts; a run that takes longer than this shows its progress.
const DEBOUNCE_MS = 250;
const SLOW_AFTER_MS = 400;

type FileInput = { name: string; bytes: Uint8Array };
type Outcome =
  | { kind: 'run'; run: RecipeRun; keys: number[] }
  | { kind: 'error'; error: unknown }
  | { kind: 'cancelled' };

const FORM_LABEL = { text: s.formText, hex: s.formHex, base64: s.formBase64 } as const;

export default function CryptoRecipeWorkbench() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const view: ByteView = values.view;

  const [text, setText] = useState('');
  const [file, setFile] = useState<FileInput | null>(null);
  const [reading, setReading] = useState(false);
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [steps, setSteps] = useState<EditorStep[]>([]);
  const [picked, setPicked] = useState(PICKER[0]?.value ?? '');
  const [addError, setAddError] = useState<ToolError | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [slow, setSlow] = useState(false);
  const [runToken, setRunToken] = useState(0);
  const [warning, setWarning] = useState<'copy' | 'download' | null>(null);
  const [pasted, setPasted] = useState('');
  const [loadError, setLoadError] = useState<ToolError | null>(null);
  const nextKey = useRef(1);
  const controller = useRef<AbortController | null>(null);
  const cancelledByPerson = useRef(false);
  const focusAfterMove = useRef<{ key: number; action: 'up' | 'down' } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const fileReadTicket = useRef(0);

  useEffect(
    () => () => {
      fileReadTicket.current += 1;
    },
    [],
  );

  const input = useMemo<Uint8Array | null>(
    () => (values.source === 'file' ? (file?.bytes ?? null) : new TextEncoder().encode(text)),
    [values.source, file, text],
  );
  const recipe = useMemo(() => toRecipe(steps), [steps]);
  const keys = useMemo(() => steps.map((step) => step.key), [steps]);
  const hasEnabledStep = useMemo(() => recipe.some((step) => step.enabled), [recipe]);
  const passthroughRun = useMemo<RecipeRun | null>(() => {
    if (!input || hasEnabledStep) return null;
    return {
      steps: recipe.map(() => ({ status: 'skipped', output: null, utf8: false, ms: 0 })),
      output: input,
      utf8: values.source === 'text' ? true : isUtf8(input),
      failure: null,
    };
  }, [input, hasEnabledStep, recipe, values.source]);

  useEffect(() => {
    // With no file chosen or no enabled steps there is nothing for the worker to run; skipping
    // the worker here also keeps its bundle off initial page load before anyone adds a step.
    if (!input || !hasEnabledStep) return;
    const current = new AbortController();
    controller.current = current;
    cancelledByPerson.current = false;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    const start = setTimeout(async () => {
      setRunning(true);
      setProgress(null);
      slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        const run = await worker.run(
          (api) =>
            api.run(
              input,
              recipe,
              workerCallback((next: RunProgress) => {
                if (!current.signal.aborted) setProgress(next);
              }),
            ),
          current.signal,
        );
        if (!current.signal.aborted) setOutcome({ kind: 'run', run, keys });
      } catch (error) {
        if (current.signal.aborted || isAbortError(error)) {
          if (cancelledByPerson.current) setOutcome({ kind: 'cancelled' });
        } else {
          setOutcome({ kind: 'error', error });
        }
      } finally {
        clearTimeout(slowTimer);
        if (controller.current === current) {
          setRunning(false);
          setSlow(false);
        }
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(slowTimer);
      current.abort();
    };
  }, [input, hasEnabledStep, recipe, keys, runToken]);

  useEffect(() => {
    const target = focusAfterMove.current;
    if (!target) return;
    focusAfterMove.current = null;
    const card = listRef.current?.querySelector(`[data-step-key="${target.key}"]`);
    const preferred = card?.querySelector<HTMLButtonElement>(`[data-action="${target.action}"]`);
    const other = card?.querySelector<HTMLButtonElement>(
      `[data-action="${target.action === 'up' ? 'down' : 'up'}"]`,
    );
    (preferred && !preferred.disabled ? preferred : other)?.focus();
  }, [steps]);

  function cancel() {
    cancelledByPerson.current = true;
    controller.current?.abort();
    setRunning(false);
    setSlow(false);
    setOutcome({ kind: 'cancelled' });
  }

  function takeText(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  async function takeFiles(files: File[]) {
    const chosen = files[0];
    if (!chosen) return;
    const tooLarge = checkFile(chosen);
    setRefusal(tooLarge);
    if (tooLarge) return;
    const ticket = ++fileReadTicket.current;
    setReading(true);
    try {
      const bytes = await readBytes(chosen);
      if (ticket !== fileReadTicket.current) return;
      setFile({ name: chosen.name, bytes });
    } catch (error) {
      if (ticket !== fileReadTicket.current) return;
      setRefusal(error instanceof ToolError ? error : new ToolError(s.fileUnreadable));
    } finally {
      if (ticket === fileReadTicket.current) setReading(false);
    }
  }

  function freshKey(): number {
    const key = nextKey.current;
    nextKey.current += 1;
    return key;
  }

  function add() {
    const operation = getOperation(picked);
    if (!operation) return;
    try {
      setSteps(addStep(steps, picked, freshKey()));
      setAddError(null);
      setAnnouncement(s.added(operation.label, steps.length + 1));
    } catch (error) {
      setAddError(error instanceof ToolError ? error : null);
    }
  }

  function move(index: number, delta: number) {
    const step = steps[index];
    const operation = step ? getOperation(step.op) : undefined;
    if (!step || !operation) return;
    focusAfterMove.current = { key: step.key, action: delta < 0 ? 'up' : 'down' };
    setSteps(moveStep(steps, index, delta));
    setAnnouncement(s.moved(operation.label, index + delta + 1));
  }

  function remove(index: number) {
    const step = steps[index];
    setSteps(removeStep(steps, index));
    setAddError(null);
    setAnnouncement(s.removed(getOperation(step?.op ?? '')?.label ?? ''));
  }

  function loadSample() {
    fileReadTicket.current += 1;
    setReading(false);
    set('source', 'text');
    setText(s.sampleText);
    setFile(null);
    setRefusal(null);
    const sample = sampleSteps(nextKey.current);
    nextKey.current += sample.length;
    setSteps(sample);
  }

  function clearAll() {
    fileReadTicket.current += 1;
    setReading(false);
    setText('');
    setFile(null);
    setRefusal(null);
    setSteps([]);
    setAddError(null);
    setWarning(null);
  }

  function load() {
    try {
      const loaded = loadRecipe(pasted, nextKey.current);
      nextKey.current += loaded.length;
      setSteps(loaded);
      setLoadError(null);
      setWarning(null);
      setAnnouncement(s.loaded(loaded.length));
    } catch (error) {
      setLoadError(error instanceof ToolError ? error : null);
    }
  }

  const run = passthroughRun ?? (input && outcome?.kind === 'run' ? outcome.run : null);
  const runKeys = passthroughRun ? keys : outcome?.kind === 'run' ? outcome.keys : null;
  const results = new Map<number, StepResult>();
  // Outputs belong to the input they came from: with no file chosen, none are shown.
  if (run && runKeys) {
    runKeys.forEach((key, index) => {
      const result = run.steps[index];
      if (result) results.set(key, result);
    });
  }
  const secrets = hasSecrets(recipe);
  const summary = run ? summarize(run, recipe) : undefined;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={loadSample}
          />
          <IconButton
            label={s.clearAll}
            icon={<Eraser aria-hidden="true" />}
            disabled={!text && !file && steps.length === 0}
            onClick={clearAll}
          />
        </div>
      </Card>

      <Pane
        title={s.inputTitle}
        flush={values.source === 'text'}
        footer={input ? s.byteCount(input.length) : undefined}
      >
        {values.source === 'text' ? (
          <TextArea
            label={s.inputLabel}
            hideLabel
            bare
            value={text}
            onChange={takeText}
            placeholder={s.inputPlaceholder}
            hint={s.inputHint}
            className="h-36"
          />
        ) : file ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 truncate font-mono text-sm text-ink">
              {s.fileInfo(file.name, formatBytes(file.bytes.length))}
            </p>
            <Button
              size="sm"
              icon={<X aria-hidden="true" />}
              onClick={() => {
                fileReadTicket.current += 1;
                setReading(false);
                setFile(null);
              }}
            >
              {s.removeFile}
            </Button>
          </div>
        ) : (
          <Dropzone
            accept={runtime?.files?.accept}
            multiple={false}
            onFiles={(files) => void takeFiles(files)}
            title={s.dropTitle}
            disabled={reading}
          />
        )}
      </Pane>
      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane title={s.stepsTitle}>
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <Select
            label={s.pickerLabel}
            value={picked}
            onChange={setPicked}
            options={PICKER}
            className="min-w-0 grow sm:max-w-md"
          />
          <Button icon={<Plus aria-hidden="true" />} onClick={add}>
            {s.addStep}
          </Button>
        </div>
        {addError ? <ErrorNotice error={addError} className="mb-4" /> : null}
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
        {steps.length === 0 ? (
          <EmptyState icon={<ListPlus aria-hidden="true" />} title={s.emptyStepsTitle}>
            {s.emptyStepsText}
          </EmptyState>
        ) : (
          <ol ref={listRef} aria-label={s.stepsList} className="flex flex-col gap-3">
            {steps.map((step, index) => (
              <StepCard
                key={step.key}
                step={step}
                index={index}
                count={steps.length}
                result={results.get(step.key)}
                stale={slow && running}
                hasInput={input !== null}
                failure={run?.failure?.step === index ? run.failure.reason : null}
                view={view}
                onMove={(delta) => move(index, delta)}
                onRemove={() => remove(index)}
                onEnabled={(enabled) => setSteps(setEnabled(steps, index, enabled))}
                onParam={(name, value) => setSteps(setParam(steps, index, name, value))}
              />
            ))}
          </ol>
        )}
      </Pane>

      <Pane
        title={s.resultTitle}
        actions={
          run && !run.failure ? (
            <div className="flex items-center gap-1">
              <CopyButton
                text={() => copyableResult(run.output, view, run.utf8)}
                label={s.copyResult}
                what={s.copyWhat}
                disabled={!canCopy(run.output, view, run.utf8)}
              />
              <DownloadButton
                filename={resultFileName(file?.name ?? null, recipe, run.utf8)}
                content={() => bytesToBlob(run.output)}
                label={s.download}
              />
            </div>
          ) : undefined
        }
      >
        <ReadoutStatus summary={summary} />
        {slow && running ? (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <ProgressBar
              label={s.runningLabel}
              value={progress ? progress.fraction : null}
              className="min-w-40 grow"
            />
            <span className="text-xs text-ink-faint">
              {progress && progress.step < progress.total
                ? s.running(progress.step + 1, progress.total)
                : s.startingRun}
            </span>
            <Button size="sm" variant="danger" onClick={cancel}>
              {s.cancel}
            </Button>
          </div>
        ) : null}
        {!input ? (
          <EmptyState title={s.chooseFileTitle}>{s.chooseFileText}</EmptyState>
        ) : !passthroughRun && outcome?.kind === 'cancelled' ? (
          <Notice
            role="status"
            actions={
              <Button size="sm" onClick={() => setRunToken((token) => token + 1)}>
                {s.runAgain}
              </Button>
            }
          >
            {s.cancelled}
          </Notice>
        ) : !passthroughRun && outcome?.kind === 'error' ? (
          <ErrorNotice error={outcome.error} />
        ) : run?.failure ? (
          <div className="flex flex-col gap-2">
            <ErrorNotice error={new ToolError(run.failure.message)} />
            <p className="text-[13px] text-ink-faint">{s.failedNote}</p>
          </div>
        ) : run ? (
          <ResultView bytes={run.output} view={view} utf8={run.utf8} stale={slow && running} />
        ) : null}
        {!canCopyResult(run, view) ? (
          <p className="mt-2 text-[13px] text-ink-faint">
            {s.tooLargeToCopy(formatBytes(MAX_COPY_CHARS))}
          </p>
        ) : null}
      </Pane>

      <Pane title={s.jsonTitle}>
        <div className="flex flex-col gap-3">
          <Notice>{s.notSaved}</Notice>
          <div className="flex flex-wrap gap-2">
            {secrets ? (
              <>
                <Button size="sm" onClick={() => setWarning('copy')}>
                  {s.copyJson}
                </Button>
                <Button size="sm" onClick={() => setWarning('download')}>
                  {s.downloadJson}
                </Button>
              </>
            ) : (
              <>
                <CopyButton
                  text={() => recipeJson(steps, true)}
                  label={s.copyJson}
                  what={s.copyJsonWhat}
                  disabled={steps.length === 0}
                />
                <DownloadButton
                  filename="recipe.json"
                  type="application/json"
                  content={() => recipeJson(steps, true)}
                  label={s.downloadJson}
                  disabled={steps.length === 0}
                />
              </>
            )}
          </div>
          {secrets && warning ? (
            <Notice
              tone="warn"
              role="alert"
              title={s.secretTitle}
              actions={
                <div className="flex flex-wrap gap-2">
                  {warning === 'copy' ? (
                    <>
                      <CopyButton
                        text={() => recipeJson(steps, false)}
                        label={s.copyWithoutSecrets}
                        what={s.copyJsonWhat}
                      />
                      <CopyButton
                        text={() => recipeJson(steps, true)}
                        label={s.copyWithSecrets}
                        what={s.copyJsonWhat}
                      />
                    </>
                  ) : (
                    <>
                      <DownloadButton
                        filename="recipe.json"
                        type="application/json"
                        content={() => recipeJson(steps, false)}
                        label={s.downloadWithoutSecrets}
                      />
                      <DownloadButton
                        filename="recipe.json"
                        type="application/json"
                        content={() => recipeJson(steps, true)}
                        label={s.downloadWithSecrets}
                      />
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setWarning(null)}>
                    {s.closeWarning}
                  </Button>
                </div>
              }
            >
              {s.secretWarning}
            </Notice>
          ) : null}
          <TextArea
            label={s.pasteLabel}
            value={pasted}
            onChange={(next) => {
              setPasted(next);
              setLoadError(null);
            }}
            placeholder={s.pastePlaceholder}
            rows={4}
          />
          <div>
            <Button size="sm" onClick={load} disabled={pasted.trim() === ''}>
              {s.loadJson}
            </Button>
          </div>
          {loadError ? <ErrorNotice error={loadError} /> : null}
        </div>
      </Pane>
    </ToolLayout>
  );
}

function canCopyResult(run: RecipeRun | null, view: ByteView): boolean {
  return !run || run.failure !== null || canCopy(run.output, view, run.utf8);
}

function Preview({ shown, total, label }: { shown: ViewedBytes; total: number; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <pre
        role="region"
        aria-label={label}
        tabIndex={0}
        className="max-h-32 scrollbar-slim overflow-auto rounded-md bg-sunken px-2.5 py-2 font-mono text-xs break-all whitespace-pre-wrap text-ink"
      >
        {shown.text}
      </pre>
      <p className="flex flex-wrap gap-x-3 text-xs text-ink-faint">
        <span>{FORM_LABEL[shown.form]}</span>
        {shown.truncated ? <span>{s.previewCut(s.byteCount(total))}</span> : null}
        {shown.lossy ? <span>{s.lossy}</span> : null}
      </p>
    </div>
  );
}

function ResultView({
  bytes,
  view,
  utf8,
  stale,
}: {
  bytes: Uint8Array;
  view: ByteView;
  utf8: boolean;
  stale: boolean;
}) {
  const shown = useMemo(() => resultPreview(bytes, view, utf8), [bytes, view, utf8]);
  return (
    <div className={stale ? 'opacity-60' : undefined} aria-busy={stale}>
      <TextArea label={s.resultLabel} hideLabel value={shown.text} readOnly rows={8} />
      <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-ink-faint">
        <span>{FORM_LABEL[shown.form]}</span>
        <span>{s.byteCount(bytes.length)}</span>
        {shown.truncated ? <span>{s.resultCut}</span> : null}
        {shown.lossy ? <span>{s.lossy}</span> : null}
      </p>
    </div>
  );
}

type StepCardProps = {
  step: EditorStep;
  index: number;
  count: number;
  result: StepResult | undefined;
  stale: boolean;
  hasInput: boolean;
  failure: string | null;
  view: ByteView;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onEnabled: (enabled: boolean) => void;
  onParam: (name: string, value: ParamValue) => void;
};

function StepCard({
  step,
  index,
  count,
  result,
  stale,
  hasInput,
  failure,
  view,
  onMove,
  onRemove,
  onEnabled,
  onParam,
}: StepCardProps) {
  const operation = getOperation(step.op);
  if (!operation) return null;
  const number = index + 1;
  const headingId = `recipe-step-${step.key}`;
  return (
    <li
      data-step-key={step.key}
      aria-labelledby={headingId}
      className="rounded-lg border border-line bg-surface p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="min-w-0 grow text-sm font-medium text-ink">
          {s.stepHeading(number, operation.label)}
        </h3>
        <Badge>{categoryLabel(operation)}</Badge>
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.moveUp(number)}
            icon={<ArrowUp aria-hidden="true" />}
            data-action="up"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          />
          <IconButton
            label={s.moveDown(number)}
            icon={<ArrowDown aria-hidden="true" />}
            data-action="down"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          />
          <IconButton
            label={s.remove(number)}
            icon={<Trash2 aria-hidden="true" />}
            onClick={onRemove}
          />
        </div>
      </div>
      <p className="mt-1 text-[13px] text-ink-soft">{operation.summary}</p>
      <div className="mt-2">
        <Toggle label={s.useStep} checked={step.enabled} onChange={onEnabled} />
      </div>
      {operation.params.length > 0 ? (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {operation.params
            .filter((param) => paramApplies(param, step.params))
            .map((param) => (
              <ParamControl
                key={param.name}
                operation={operation}
                param={param}
                values={step.params}
                onChange={(value) => onParam(param.name, value)}
              />
            ))}
        </div>
      ) : null}
      <div className={stale ? 'mt-3 opacity-60' : 'mt-3'} aria-busy={stale}>
        {hasInput ? (
          <StepOutput number={number} result={result} failure={failure} view={view} />
        ) : null}
      </div>
    </li>
  );
}

function categoryLabel(operation: Operation): string {
  return CATEGORIES.find((category) => category.id === operation.category)?.label ?? '';
}

function StepOutput({
  number,
  result,
  failure,
  view,
}: {
  number: number;
  result: StepResult | undefined;
  failure: string | null;
  view: ByteView;
}) {
  if (!result) return <p className="text-xs text-ink-faint">{s.stepWaiting}</p>;
  if (result.status === 'skipped') return <p className="text-xs text-ink-faint">{s.stepSkipped}</p>;
  if (result.status === 'not-run') return <p className="text-xs text-ink-faint">{s.stepNotRun}</p>;
  if (result.status === 'failed') {
    return <Notice tone="danger">{failure}</Notice>;
  }
  const output = result.output ?? new Uint8Array(0);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-ink-soft">
        {s.stepOutput(s.byteCount(output.length), s.milliseconds(formatNumber(result.ms, 0)))}
      </p>
      <StepPreview bytes={output} utf8={result.utf8} view={view} number={number} />
    </div>
  );
}

function StepPreview({
  bytes,
  utf8,
  view,
  number,
}: {
  bytes: Uint8Array;
  utf8: boolean;
  view: ByteView;
  number: number;
}) {
  const shown = useMemo(() => stepPreview(bytes, view, utf8), [bytes, view, utf8]);
  return <Preview shown={shown} total={bytes.length} label={s.stepOutputLabel(number)} />;
}

function ParamControl({
  operation,
  param,
  values,
  onChange,
}: {
  operation: Operation;
  param: ParamSpec;
  values: EditorStep['params'];
  onChange: (value: ParamValue) => void;
}) {
  const value = values[param.name];
  if (param.kind === 'choice') {
    return (
      <Select
        label={param.label}
        value={typeof value === 'string' ? value : param.default}
        onChange={onChange}
        options={param.options}
        hint={param.help}
      />
    );
  }
  if (param.kind === 'integer') {
    return (
      <NumberInput
        label={param.label}
        value={typeof value === 'number' ? value : param.default}
        onChange={onChange}
        min={param.min}
        max={param.max}
        step={1}
        unit={param.unit}
        hint={param.help}
      />
    );
  }
  const random = param.randomBytes !== undefined;
  return (
    <div className="flex items-end gap-1">
      <TextInput
        label={param.label}
        value={typeof value === 'string' ? value : ''}
        onChange={onChange}
        mono={param.mono}
        hint={param.help}
        className="min-w-0 grow"
      />
      {random ? (
        <IconButton
          label={s.randomFill(param.label)}
          icon={<Dices aria-hidden="true" />}
          className={param.help ? 'mb-6' : undefined}
          onClick={() => onChange(randomParamHex(operation, param.name, values) ?? '')}
        />
      ) : null}
    </div>
  );
}
