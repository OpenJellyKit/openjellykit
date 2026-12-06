'use client';

import { Layers, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes } from '@/lib/format';
import { readText } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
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
  SafeHtml,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { IconFile } from './logic';
import { fields } from './options';
import { SAMPLE_ICONS } from './sample';
import type { SpriteWorkerApi } from './sprite.worker';
import { s } from './strings';

const worker = createWorkerClient<SpriteWorkerApi>(
  () => new Worker(new URL('./sprite.worker.ts', import.meta.url), { type: 'module' }),
);

type Held = IconFile & { size: number };

export default function SvgSpriteBuilder() {
  const { values, set } = useFieldValues(fields);
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const [icons, setIcons] = useState<Held[]>([]);
  const [messages, setMessages] = useState<string[]>([]);
  const [readError, setReadError] = useState<unknown>(null);

  const onFiles = async (files: File[]) => {
    const held = icons.reduce((sum, icon) => sum + icon.size, 0);
    const intake = admit(files, { count: icons.length, bytes: held });
    setMessages([...intake.refused, ...intake.warnings]);
    setReadError(null);
    try {
      const added = await Promise.all(
        intake.accepted.map(async (file) => ({
          name: file.name,
          text: await readText(file),
          size: file.size,
        })),
      );
      setIcons((current) => [...current, ...added]);
    } catch (error) {
      setReadError(error);
    }
  };

  const loadSample = () => {
    setMessages([]);
    setReadError(null);
    setIcons(SAMPLE_ICONS.map((icon) => ({ ...icon, size: icon.text.length })));
  };

  const request = useMemo(() => ({ icons, values }), [icons, values]);
  const live = useLiveResult(
    request,
    (input, signal) =>
      input.icons.length > 0
        ? worker.run((api) => api.buildSprite(input.icons, input.values), signal)
        : null,
    150,
  );
  const sprite = live.outcome?.ok ? live.outcome.value : null;
  const error = live.outcome && !live.outcome.ok ? live.outcome.error : null;
  const busy = icons.length > 0 && (live.pending || !live.outcome);
  const spriteName =
    values.usage === 'external' && values.spriteFile.trim() !== ''
      ? (values.spriteFile.trim().split('/').pop() ?? 'sprite.svg')
      : 'sprite.svg';

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Card className="flex flex-col gap-4 p-4">
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Dropzone
            accept={runtime?.files?.accept ?? []}
            onFiles={(files) => void onFiles(files)}
            title={s.dropTitle}
            hint={s.dropHint}
            compact={icons.length > 0}
          />
          {messages.map((message) => (
            <Notice key={message} tone="warn" role="alert">
              {message}
            </Notice>
          ))}
          {readError ? <ErrorNotice error={readError} /> : null}

          {icons.length === 0 ? (
            <EmptyState
              icon={<Layers aria-hidden="true" />}
              title={s.emptyTitle}
              actions={
                <Button
                  icon={<Sparkles aria-hidden="true" className="size-4" />}
                  onClick={loadSample}
                >
                  {s.sample}
                </Button>
              }
            >
              {s.emptyText}
            </EmptyState>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="status" aria-live="polite" className="min-h-6 text-sm text-ink-soft">
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner />
                    {s.building}
                  </span>
                ) : sprite ? (
                  s.summary(sprite.icons.length, formatBytes(sprite.bytes))
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 aria-hidden="true" className="size-4" />}
                onClick={() => {
                  setIcons([]);
                  setMessages([]);
                }}
              >
                {s.clear}
              </Button>
            </div>
          )}

          {error ? <ErrorNotice error={error} /> : null}

          {sprite && icons.length > 0 && !error ? (
            <>
              {sprite.notes.length > 0 ? (
                <Notice tone="warn" title={s.notesTitle(sprite.notes.length)}>
                  <ul className="list-disc ps-5">
                    {sprite.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </Notice>
              ) : null}

              <Pane
                title={s.spriteTitle}
                actions={
                  <>
                    <CopyButton text={sprite.sprite} what={s.copySprite} />
                    <DownloadButton
                      filename={spriteName}
                      content={sprite.sprite}
                      type="image/svg+xml"
                      label={s.download}
                    />
                  </>
                }
                flush
              >
                <TextArea
                  label={s.spriteLabel}
                  hideLabel
                  bare
                  mono
                  readOnly
                  rows={8}
                  value={sprite.sprite}
                  className="text-xs"
                />
              </Pane>

              <Pane title={s.iconsTitle}>
                <ul className="flex flex-col divide-y divide-line">
                  {sprite.icons.map((icon) => (
                    <li key={icon.id} className="flex items-center gap-3 py-2">
                      <div
                        role="img"
                        aria-label={s.previewOf(icon.id)}
                        className="checker flex size-10 shrink-0 items-center justify-center rounded-sm border border-line p-1 text-ink [&_svg]:size-full"
                      >
                        <SafeHtml html={icon.preview} profile="svg" className="size-full" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-mono text-sm">{icon.id}</span>
                        <code className="truncate text-xs text-ink-soft">{icon.snippet}</code>
                      </div>
                      <CopyButton text={icon.snippet} what={s.copySnippet(icon.id)} />
                    </li>
                  ))}
                </ul>
              </Pane>
            </>
          ) : null}
        </div>
      </div>
    </ToolLayout>
  );
}
