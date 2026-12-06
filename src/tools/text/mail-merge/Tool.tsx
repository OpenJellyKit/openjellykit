'use client';

import { Eraser, Mails, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { extensionOf, readText } from '@/lib/files';
import { zipFiles } from '@/lib/download';
import {
  Card,
  CopyButton,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import { combine, mergeLetters } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A template and a table are two inputs, which no shell provides, so this is composed from the
 * UI kit as text/text-diff is. Merging is plain string work and runs on the main thread: the row
 * count and the output size are capped in logic.ts.
 */

const PREVIEW_LETTERS = 20;
const DATA_EXTENSIONS = new Set(['csv', 'tsv']);

export default function MailMerge() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [template, setTemplate] = useState('');
  const [data, setData] = useState('');

  const job = useMemo(() => ({ template, data, values }), [template, data, values]);
  const { outcome } = useLiveResult(
    job,
    async (current) => {
      if (!current.template.trim() && !current.data.trim()) return null;
      return mergeLetters(current.template, current.data, current.values);
    },
    200,
  );

  const hasInput = Boolean(template || data);
  const result = outcome?.ok ? outcome.value : null;

  function take(next: string, apply: (value: string) => void) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) apply(next);
  }

  async function openFiles(files: File[]) {
    const picked = files.slice(0, 2);
    for (const file of picked) {
      const tooLarge = checkTextFile(file);
      if (tooLarge) {
        setRefusal(tooLarge);
        return;
      }
    }
    try {
      const texts = await Promise.all(picked.map((file) => readText(file)));
      setRefusal(null);
      picked.forEach((file, index) => {
        const text = texts[index] ?? '';
        const isData =
          DATA_EXTENSIONS.has(extensionOf(file.name)) ||
          // Two files of the same kind: the second one is the data.
          (picked.length === 2 &&
            index === 1 &&
            !DATA_EXTENSIONS.has(extensionOf(picked[0]?.name ?? '')));
        if (isData) setData(text);
        else setTemplate(text);
      });
    } catch {
      setRefusal(new ToolError(s.fileRefused(picked.map((file) => file.name).join(', '))));
    }
  }

  const shown = result ? result.letters.slice(0, PREVIEW_LETTERS) : [];

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setTemplate(s.sampleTemplate);
              setData(s.sampleData);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setTemplate('');
              setData('');
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      <Dropzone
        compact
        multiple
        accept={runtime?.files?.accept}
        title={s.openFiles}
        hint={s.openFilesHint}
        onFiles={(files) => void openFiles(files)}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.template} flush>
          <TextArea
            label={s.templateText}
            hideLabel
            bare
            value={template}
            onChange={(next) => take(next, setTemplate)}
            placeholder={s.templatePlaceholder}
            className="h-56 lg:h-72"
          />
        </Pane>
        <Pane title={s.data} flush>
          <TextArea
            label={s.dataText}
            hideLabel
            bare
            mono
            value={data}
            onChange={(next) => take(next, setData)}
            placeholder={s.dataPlaceholder}
            className="h-56 lg:h-72"
          />
        </Pane>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane
        title={s.result}
        actions={
          result ? (
            <div className="flex flex-wrap items-center gap-1">
              <CopyButton
                text={() => combine(result.letters, values.separator)}
                what={s.allLetters}
                label={s.copyAll}
              />
              <DownloadButton
                filename="merged-letters.txt"
                content={() => combine(result.letters, values.separator)}
                label={s.downloadCombined}
              />
              <DownloadButton
                filename="merged-letters.zip"
                content={() =>
                  zipFiles(
                    result.letters.map((letter) => ({
                      name: letter.name,
                      blob: new Blob([letter.text], { type: 'text/plain' }),
                    })),
                  )
                }
                label={s.downloadZip}
              />
            </div>
          ) : null
        }
      >
        {outcome && !outcome.ok && hasInput ? (
          <ErrorNotice error={outcome.error} />
        ) : result && hasInput ? (
          <div className="flex flex-col gap-3">
            <Notice tone={result.placeholders === 0 ? 'warn' : 'ok'} role="status">
              {result.placeholders === 0
                ? s.noPlaceholders
                : s.merged(result.letters.length, result.placeholders)}
            </Notice>
            {result.blanks > 0 ? <Notice tone="warn">{s.emptyCells(result.blanks)}</Notice> : null}
            <ol className="flex flex-col gap-3">
              {shown.map((letter) => (
                <li key={letter.row} className="rounded-md border border-line bg-surface">
                  <p className="border-b border-line bg-sunken px-3 py-1.5 font-mono text-xs text-ink-soft">
                    {s.letterHeading(letter.row, letter.name)}
                  </p>
                  <pre className="max-h-72 scrollbar-slim overflow-auto px-3 py-2 font-sans text-sm break-words whitespace-pre-wrap text-ink">
                    {letter.text}
                  </pre>
                </li>
              ))}
            </ol>
            {result.letters.length > shown.length ? (
              <Notice tone="info">{s.previewOf(shown.length, result.letters.length)}</Notice>
            ) : null}
          </div>
        ) : (
          <EmptyState icon={<Mails aria-hidden="true" />} title={s.nothingYet}>
            {s.nothingYetHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
