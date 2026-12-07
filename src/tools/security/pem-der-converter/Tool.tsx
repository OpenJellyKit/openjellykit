'use client';

import { Eraser, FileKey, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { baseName } from '@/lib/files';
import {
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Readout,
  TextArea,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { convert, downloadName, inputFromBytes, MAX_BLOCKS } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * The input is text, but DER is binary and both directions end in a file, so
 * no shell fits: the person pastes PEM or opens a file, and each block found
 * gets its PEM and Base64 forms with downloads of either.
 */
export default function PemDerConverter() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<{ name: string; size: number } | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const settled = useDebouncedValue(text, 150);

  const outcome = useMemo(() => {
    try {
      return { ok: true as const, value: convert(settled, values) };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [settled, values]);

  function take(next: string) {
    const tooLarge = checkText(next);
    setProblem(tooLarge);
    if (!tooLarge) setText(next);
  }

  async function open(files: File[]) {
    const [file] = files;
    if (!file) return;
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setProblem(tooLarge);
      return;
    }
    try {
      const next = inputFromBytes(new Uint8Array(await file.arrayBuffer()));
      const textTooLarge = checkText(next);
      setProblem(textTooLarge);
      if (textTooLarge) return;
      setText(next);
      setFileName({ name: file.name, size: file.size });
    } catch (error) {
      setProblem(error);
    }
  }

  const conversion = outcome.ok ? outcome.value : null;
  const stem = fileName ? baseName(fileName.name) : null;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setProblem(null);
              setFileName(null);
              setText(s.sample);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!text}
            onClick={() => {
              setProblem(null);
              setFileName(null);
              setText('');
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <Pane title={s.input} flush>
            <TextArea
              label={s.inputLabel}
              hideLabel
              bare
              mono
              value={text}
              onChange={(next) => {
                setFileName(null);
                take(next);
              }}
              placeholder={s.inputPlaceholder}
              className="h-56 lg:h-80"
            />
          </Pane>
          <Dropzone
            compact
            accept={runtime?.files?.accept}
            multiple={false}
            onFiles={(files) => void open(files)}
            title={s.openFile}
            hint={s.dropHint}
          />
          {fileName && !problem ? (
            <p className="text-xs text-ink-soft">{s.loadedFile(fileName.name, fileName.size)}</p>
          ) : null}
          {problem ? <ErrorNotice error={problem} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {!outcome.ok ? (
            <ErrorNotice error={outcome.error} />
          ) : conversion && conversion.blocks.length > 0 ? (
            <>
              <Notice tone="ok" role="status">
                {s.summary(
                  conversion.total,
                  conversion.blocks.map((block) => block.kindName).join(', '),
                )}
              </Notice>
              {conversion.total > MAX_BLOCKS ? (
                <Notice tone="info">{s.tooManyBlocks(MAX_BLOCKS)}</Notice>
              ) : null}
              {conversion.blocks.map((block) => (
                <Pane
                  key={block.index}
                  title={s.blockTitle(block.index, block.kindName)}
                  actions={
                    <div className="flex flex-wrap gap-1">
                      <DownloadButton
                        label={s.downloadDer}
                        filename={downloadName(stem, block, conversion.blocks.length, 'der')}
                        type="application/octet-stream"
                        content={() =>
                          new Blob([block.der.slice()], { type: 'application/octet-stream' })
                        }
                      />
                      {block.pem ? (
                        <DownloadButton
                          label={s.downloadPem}
                          filename={downloadName(stem, block, conversion.blocks.length, 'pem')}
                          type="application/x-pem-file"
                          content={block.pem}
                        />
                      ) : null}
                    </div>
                  }
                >
                  <Readout data={block.readout} />
                </Pane>
              ))}
            </>
          ) : (
            <Pane title={s.results}>
              <EmptyState icon={<FileKey aria-hidden="true" />} title={s.nothingYet}>
                {s.nothingYetHint}
              </EmptyState>
            </Pane>
          )}
        </div>
      </div>
    </ToolLayout>
  );
}
