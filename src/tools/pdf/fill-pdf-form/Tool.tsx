'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormField, FormFieldValue, PdfForm } from '@/engines/pdf-form';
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
  Notice,
  Pane,
  ProgressBar,
  Select,
  TextArea,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { FormWorkerApi } from './form.worker';
import {
  changedFills,
  emptyRequired,
  fieldHint,
  fieldLabel,
  fillableFields,
  filledName,
  hasProblems,
  startingEdits,
  valueProblem,
  type Edits,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<FormWorkerApi>(
  () => new Worker(new URL('./form.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { file: File; form: PdfForm };
type Saved = { name: string; blob: Blob; readerDrawn: number };

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: FormFieldValue | undefined;
  onChange: (value: FormFieldValue) => void;
}) {
  const label = fieldLabel(field);
  const disabled = field.flags.includes('readOnly');
  const hint = disabled ? s.readOnlyHint(fieldHint(field)) : fieldHint(field);
  const problem = valueProblem(field, value) ?? undefined;
  const text = typeof value === 'string' ? value : '';

  switch (field.kind) {
    case 'text':
      return field.flags.includes('multiline') ? (
        <div className="flex flex-col gap-1">
          <TextArea
            label={label}
            value={text}
            onChange={(next) => onChange(next)}
            hint={hint}
            rows={4}
            disabled={disabled}
          />
          {problem ? <p className="text-sm text-danger">{problem}</p> : null}
        </div>
      ) : (
        <TextInput
          label={label}
          value={text}
          onChange={(next) => onChange(next)}
          hint={hint}
          error={problem}
          disabled={disabled}
          spellCheck={!field.flags.includes('doNotSpellCheck')}
          autoComplete="off"
        />
      );
    case 'checkbox':
      return (
        <Toggle
          label={label}
          checked={value === true}
          onChange={(next) => onChange(next)}
          hint={hint}
          disabled={disabled}
        />
      );
    case 'radio':
    case 'dropdown':
      if (field.kind === 'dropdown' && field.flags.includes('editable')) {
        return (
          <TextInput
            label={label}
            value={text}
            onChange={(next) => onChange(next)}
            hint={s.editableHint(hint, field.options.join(', '))}
            disabled={disabled}
            autoComplete="off"
          />
        );
      }
      return (
        <Select
          label={label}
          value={text}
          onChange={(next) => onChange(next === '' ? null : next)}
          hint={hint}
          disabled={disabled}
          options={[
            { value: '', label: s.noChoice },
            ...field.options.map((option) => ({ value: option, label: option })),
          ]}
        />
      );
    case 'list': {
      const chosen = Array.isArray(value) ? value : [];
      if (!field.flags.includes('multiSelect')) {
        return (
          <Select
            label={label}
            value={chosen[0] ?? ''}
            onChange={(next) => onChange(next === '' ? [] : [next])}
            hint={hint}
            disabled={disabled}
            options={[
              { value: '', label: s.noChoice },
              ...field.options.map((option) => ({ value: option, label: option })),
            ]}
          />
        );
      }
      return (
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="text-[13px] font-medium text-ink">{label}</legend>
          <p className="text-xs text-ink-soft">{hint}</p>
          {field.options.map((option) => (
            <Toggle
              key={option}
              label={option}
              checked={chosen.includes(option)}
              disabled={disabled}
              onChange={(on) =>
                onChange(
                  field.options.filter((item) => (item === option ? on : chosen.includes(item))),
                )
              }
            />
          ))}
        </fieldset>
      );
    }
    default:
      return null;
  }
}

export default function FillPdfForm() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values: options, set } = useFieldValues(fields);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [edits, setEdits] = useState<Edits>(new Map());
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const running = useRef<AbortController | null>(null);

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
      const form = await worker.run((api) => api.read(file), signal);
      if (running.current !== controller || signal.aborted) return;
      setLoaded({ file, form });
      setEdits(startingEdits(form));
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
      const fills = changedFills(loaded.form, edits);
      const result = await worker.run(
        (api) => api.fill(loaded.file, fills, { flatten: options.flatten }),
        signal,
      );
      if (running.current !== controller || signal.aborted) return;
      setSaved({
        name: filledName(loaded.file.name, options.flatten),
        blob: bytesToBlob(result.bytes, 'application/pdf'),
        readerDrawn: result.readerDrawn.length,
      });
    } catch (thrown) {
      if (running.current !== controller || signal.aborted || isAbortError(thrown)) return;
      setError(thrown);
    } finally {
      finish(controller);
    }
  }

  function edit(name: string, value: FormFieldValue) {
    setSaved(null);
    setEdits((previous) => new Map(previous).set(name, value));
  }

  const form = loaded?.form;
  const fillable = form ? fillableFields(form) : [];
  const changes = form ? changedFills(form, edits).length : 0;
  const canSave =
    form !== undefined &&
    busy === null &&
    fillable.length > 0 &&
    !hasProblems(form, edits) &&
    (changes > 0 || options.flatten);
  const missing = form ? emptyRequired(form, edits) : 0;
  const skipped = form ? form.fields.length - fillable.length : 0;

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
      {loaded && form ? (
        fillable.length === 0 ? (
          <Notice tone="info" title={form.xfa ? s.xfaOnly : s.noFields}>
            {form.xfa ? null : s.noFieldsHelp}
          </Notice>
        ) : (
          <Pane
            title={s.formTitle}
            footer={s.fileFacts(loaded.file.name, form.fields.length, form.pageCount)}
          >
            <div className="flex flex-col gap-4">
              {form.xfa && <Notice tone="warn">{s.xfa}</Notice>}
              {form.truncated && <Notice tone="warn">{s.truncated(form.fields.length)}</Notice>}
              <div className="grid gap-4 sm:grid-cols-2">
                {fillable.map((field, index) => (
                  <FieldControl
                    key={`${index}:${field.name}`}
                    field={field}
                    value={edits.get(field.name)}
                    onChange={(value) => edit(field.name, value)}
                  />
                ))}
              </div>
              {skipped > 0 && <p className="text-sm text-ink-soft">{s.skipped(skipped)}</p>}
              <FieldsForm
                fields={fields}
                values={options}
                onChange={(key, value) => {
                  setSaved(null);
                  set(key, value);
                }}
                layout="stack"
              />
              {missing > 0 && <Notice tone="warn">{s.requiredEmpty(missing)}</Notice>}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
                  {busy === 'saving' ? s.saving : s.save}
                </Button>
                <Button
                  disabled={busy !== null || changes === 0}
                  onClick={() => {
                    setSaved(null);
                    setEdits(startingEdits(form));
                  }}
                >
                  {s.reset}
                </Button>
              </div>
              {busy === 'saving' && <ProgressBar value={null} label={s.saving} />}
              <div role="status" aria-live="polite" className="flex flex-col gap-3">
                {saved !== null ? (
                  <>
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
                    {saved.readerDrawn > 0 && (
                      <Notice tone="warn">{s.readerDrawn(saved.readerDrawn)}</Notice>
                    )}
                  </>
                ) : (
                  changes === 0 &&
                  !options.flatten && <p className="text-sm text-ink-soft">{s.unchanged}</p>
                )}
              </div>
            </div>
          </Pane>
        )
      ) : (
        busy === null &&
        error === null && <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      )}
    </ToolLayout>
  );
}
