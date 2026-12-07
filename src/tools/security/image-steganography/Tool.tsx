'use client';

import { EyeOff, ImageUp, ScanSearch } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { byteLength } from '@/lib/text';
import {
  Button,
  Card,
  CopyButton,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import type { LoadedImage } from './canvas';
import type { Revealed } from './logic';
import { fields } from './options';
import { s } from './strings';

type Source = LoadedImage & { file: File; plainCapacity: number; encryptedCapacity: number };
type Result =
  { kind: 'hidden'; blob: Blob; encrypted: boolean } | ({ kind: 'revealed' } & Revealed);

/*
 * Two modes over one image, with a password and a message, and an image or a
 * text as the result: no shell has that shape, so the tool is composed from
 * the kit. The work is a short pass over the pixels plus, with a password,
 * one key derivation; both are quick enough to run on an action.
 */
export default function ImageSteganography() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [outcome, setOutcome] = useState<{
    inputs: object;
    result?: Result;
    error?: unknown;
  } | null>(null);
  const run = useRef<AbortController | null>(null);
  const preview = useObjectUrl(source?.file);

  // A result belongs to the inputs that made it, and is shown only while they stay the same.
  const inputs = useMemo(
    () => ({ mode: values.mode, message: values.message, password: values.password, source }),
    [values.mode, values.message, values.password, source],
  );
  const current = outcome?.inputs === inputs ? outcome : null;
  const result = current?.result ?? null;
  const error = current?.error ?? loadError;

  useEffect(() => () => run.current?.abort(), []);

  async function open(files: File[]) {
    const [file] = files;
    if (!file) return;
    const refusal = checkFile(file);
    setLoadError(refusal);
    if (refusal) return;
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    setBusy(false);
    setLoading(true);
    setSource(null);
    try {
      const [{ readPixels }, { capacityBytes, messageCapacity }] = await Promise.all([
        import('./canvas'),
        import('./logic'),
      ]);
      if (controller.signal.aborted) return;
      const loaded = await readPixels(file, controller.signal);
      if (controller.signal.aborted) return;
      const capacity = capacityBytes(loaded.pixels);
      setSource({
        ...loaded,
        file,
        plainCapacity: messageCapacity(capacity, false),
        encryptedCapacity: messageCapacity(capacity, true),
      });
    } catch (caught) {
      if (!controller.signal.aborted) setLoadError(caught);
    } finally {
      if (run.current === controller && !controller.signal.aborted) setLoading(false);
    }
  }

  async function act() {
    if (!source) {
      setLoadError(new ToolError(s.noImage));
      return;
    }
    const started = inputs;
    const controller = new AbortController();
    run.current?.abort();
    run.current = controller;
    setLoading(false);
    setBusy(true);
    setLoadError(null);
    setOutcome(null);
    try {
      const [{ readPixels, writePng }, { extract, hideMessage, revealMessage }] = await Promise.all(
        [import('./canvas'), import('./logic')],
      );
      if (controller.signal.aborted) return;
      const options = { signal: controller.signal };
      if (values.mode === 'hide') {
        const pixels = await hideMessage(source.pixels, values.message, values.password, options);
        if (controller.signal.aborted) return;
        const blob = await writePng(pixels, source.width, source.height);
        if (controller.signal.aborted) return;
        // Read the file back as a recipient would, so a browser that alters
        // pixels on the way out can never hand over an image that says nothing.
        const check = await readPixels(blob, controller.signal);
        if (controller.signal.aborted) return;
        if (!extract(check.pixels)) throw new ToolError(s.canvasNoisy);
        setOutcome({
          inputs: started,
          result: { kind: 'hidden', blob, encrypted: Boolean(values.password) },
        });
      } else {
        const revealed = await revealMessage(source.pixels, values.password, options);
        if (controller.signal.aborted) return;
        setOutcome({ inputs: started, result: { kind: 'revealed', ...revealed } });
      }
    } catch (caught) {
      if (!controller.signal.aborted) setOutcome({ inputs: started, error: caught });
    } finally {
      if (run.current === controller && !controller.signal.aborted) setBusy(false);
    }
  }

  const hiding = values.mode === 'hide';
  const room = source ? (values.password ? source.encryptedCapacity : source.plainCapacity) : 0;
  const used = byteLength(values.message);
  const outName = source ? `${baseName(source.file.name)}-hidden.png` : 'hidden.png';

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
          </Card>
          <Pane title={s.image}>
            {source && preview ? (
              <div className="flex flex-col gap-3">
                <img
                  src={preview}
                  alt={s.imageAlt(source.file.name)}
                  className="checker max-h-64 w-full rounded-md object-contain"
                />
                <p className="text-sm text-ink-soft">{s.imageInfo(source.width, source.height)}</p>
                {hiding ? <p className="text-sm text-ink-soft">{s.capacity(room)}</p> : null}
                {hiding && values.message ? (
                  <p className={used > room ? 'text-sm text-danger' : 'text-sm text-ink-soft'}>
                    {s.used(used, room)}
                  </p>
                ) : null}
                <Dropzone
                  compact
                  accept={runtime?.files?.accept}
                  multiple={false}
                  onFiles={(files) => void open(files)}
                  title={s.clearImage}
                />
              </div>
            ) : (
              <Dropzone
                accept={runtime?.files?.accept}
                multiple={false}
                onFiles={(files) => void open(files)}
                title={hiding ? s.dropTitleHide : s.dropTitleReveal}
                hint={s.dropHint}
              />
            )}
            {loading ? (
              <div className="mt-3">
                <ProgressBar label={s.working} />
              </div>
            ) : null}
          </Pane>
        </div>

        <Pane title={s.result}>
          <div className="flex flex-col gap-4">
            <Button
              variant="primary"
              icon={hiding ? <EyeOff aria-hidden="true" /> : <ScanSearch aria-hidden="true" />}
              disabled={!source || busy || (hiding && !values.message)}
              onClick={() => void act()}
            >
              {hiding ? s.hideButton : s.revealButton}
            </Button>
            {busy ? <ProgressBar label={hiding ? s.encrypting : s.decrypting} /> : null}
            {error ? <ErrorNotice error={error} /> : null}
            {result?.kind === 'hidden' ? (
              <>
                <Notice tone="ok" role="status">
                  {result.encrypted ? s.hiddenEncrypted : s.hidden}
                </Notice>
                <DownloadButton
                  label={s.download}
                  filename={outName}
                  type="image/png"
                  content={result.blob}
                  variant="primary"
                  size="md"
                />
                <Notice tone="warn">{s.keepPng}</Notice>
              </>
            ) : result?.kind === 'revealed' ? (
              <>
                <Notice tone="ok" role="status">
                  {result.encrypted ? s.revealedEncrypted : s.revealed}
                </Notice>
                <TextArea
                  label={s.revealedText}
                  value={result.text}
                  readOnly
                  onChange={() => undefined}
                  className="h-48"
                />
                <CopyButton text={result.text} what={s.revealedText} />
              </>
            ) : !error && !busy ? (
              <EmptyState icon={<ImageUp aria-hidden="true" />} title={s.nothingYet}>
                {s.nothingYetHint}
              </EmptyState>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
