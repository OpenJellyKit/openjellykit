'use client';

import { useMemo, useRef, useState } from 'react';
import { bytesToBlob, readBytes } from '@/lib/files';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  LazyResultBar,
  Notice,
  preloadResultBar,
  Pane,
  ProgressBar,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  INFO_KEYS,
  MAX_FIELD_LENGTH,
  fieldProblems,
  formatNow,
  hasChanges,
  readInfo,
  writeInfo,
  type InfoKey,
  type InfoValues,
  type LoadedInfo,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const LABELS: Record<InfoKey, string> = {
  title: s.title,
  author: s.author,
  subject: s.subject,
  keywords: s.keywords,
  creator: s.creator,
  producer: s.producer,
  created: s.created,
  modified: s.modified,
};

const HINTS: Partial<Record<InfoKey, string>> = {
  keywords: s.keywordsHint,
  creator: s.creatorHint,
  producer: s.producerHint,
  created: s.dateHint,
  modified: s.dateHint,
};

type Loaded = { file: File; data: Uint8Array; info: LoadedInfo };

export default function PdfMetadataEditor() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values: options, set } = useFieldValues(fields);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [edits, setEdits] = useState<InfoValues | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [saved, setSaved] = useState<{ name: string; blob: Blob } | null>(null);
  const attempt = useRef(0);

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    setSaved(null);
    if (refusal) {
      setError(refusal);
      return;
    }
    const current = ++attempt.current;
    setError(null);
    setBusy('reading');
    try {
      const data = await readBytes(file);
      const info = await readInfo(data);
      if (current !== attempt.current) return;
      setLoaded({ file, data, info });
      setEdits(info.values);
    } catch (thrown) {
      if (current !== attempt.current) return;
      setError(thrown);
      setLoaded(null);
      setEdits(null);
    } finally {
      if (current === attempt.current) setBusy(null);
    }
  }

  async function save() {
    // A copy is on its way: the bar that will hold it is fetched now.
    preloadResultBar();
    if (!loaded || !edits) return;
    setError(null);
    setSaved(null);
    setBusy('saving');
    try {
      const output = await writeInfo(
        loaded.data,
        loaded.file.name,
        loaded.info.values,
        edits,
        options,
      );
      setSaved({ name: output.name, blob: bytesToBlob(output.data, 'application/pdf') });
    } catch (thrown) {
      setError(thrown);
    } finally {
      setBusy(null);
    }
  }

  function edit(key: InfoKey, value: string) {
    setSaved(null);
    setEdits((previous) => (previous ? { ...previous, [key]: value } : previous));
  }

  const problems = loaded && edits ? fieldProblems(edits, loaded.info.values) : {};
  const canSave =
    loaded !== null &&
    edits !== null &&
    busy === null &&
    Object.keys(problems).length === 0 &&
    hasChanges(loaded.info, edits, options);

  const outputs = useMemo(() => (saved ? [saved] : []), [saved]);

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={loaded !== null}
        disabled={busy !== null}
      />
      {busy === 'reading' && <ProgressBar value={null} label={s.reading} />}
      {error !== null && <ErrorNotice error={error} />}
      {loaded && edits ? (
        <Pane
          title={s.propertiesTitle}
          footer={s.fileFacts(loaded.file.name, loaded.info.pageCount)}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {INFO_KEYS.map((key) => (
              <div key={key} className="flex flex-col gap-2">
                <TextInput
                  label={LABELS[key]}
                  value={edits[key]}
                  onChange={(value) => edit(key, value)}
                  hint={HINTS[key]}
                  error={problems[key]}
                  maxLength={MAX_FIELD_LENGTH + 1}
                  spellCheck={key === 'title' || key === 'subject' || key === 'keywords'}
                />
                {key === 'modified' && (
                  <Button size="sm" className="self-start" onClick={() => edit(key, formatNow())}>
                    {s.now}
                  </Button>
                )}
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-4">
            {loaded.info.hasXmp ? (
              <>
                <Notice tone="info">{s.hasXmp}</Notice>
                <FieldsForm
                  fields={fields}
                  values={options}
                  onChange={(key, value) => {
                    setSaved(null);
                    set(key, value);
                  }}
                  layout="stack"
                />
              </>
            ) : (
              <Notice tone="neutral">{s.noXmp}</Notice>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                // Once the copy exists, saving it is the one filled button.
                variant={saved ? 'secondary' : 'primary'}
                disabled={!canSave}
                onClick={() => void save()}
              >
                {busy === 'saving' ? s.saving : s.save}
              </Button>
              <Button
                disabled={busy !== null}
                onClick={() => {
                  setSaved(null);
                  setEdits(loaded.info.values);
                }}
              >
                {s.reset}
              </Button>
            </div>
            <div role="status" aria-live="polite">
              {saved !== null ? (
                <LazyResultBar
                  status="done"
                  headline={s.copyReady}
                  detail={s.propertiesRewritten}
                  outputs={outputs}
                  next={runtime?.next}
                />
              ) : (
                !hasChanges(loaded.info, edits, options) && (
                  <p className="text-sm text-ink-soft">{s.unchanged}</p>
                )
              )}
            </div>
          </div>
        </Pane>
      ) : (
        busy === null && <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      )}
    </ToolLayout>
  );
}
