'use client';

import { Trash2, Type } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  Select,
  Slider,
  TextInput,
  Toggle,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { FontWorkerApi } from './font.worker';
import {
  buildReadout,
  codePointLabel,
  displayCharacter,
  featureSettings,
  type FontReport,
} from './logic';
import { s } from './strings';

const worker = createWorkerClient<FontWorkerApi>(
  () => new Worker(new URL('./font.worker.ts', import.meta.url), { type: 'module' }),
);

const PAGE = 256;
const WATERFALL = [12, 16, 24, 36, 48, 72] as const;

type Entry = { id: number; file: File };

type Settled =
  | { status: 'error'; error: unknown }
  | { status: 'ready'; report: FontReport; file: File; family: string | null };

type View = { status: 'idle' } | { status: 'loading' } | Settled;

/** Registers the font with the page so text can be set in it; null if the browser refuses it. */
async function registerFace(
  family: string,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<FontFace | null> {
  if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts)
    return null;
  try {
    const face = new FontFace(family, bytes);
    await face.load();
    document.fonts.add(face);
    return face;
  } catch {
    return null;
  }
}

export default function FontPreview() {
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [result, setResult] = useState<{ id: number; view: Settled } | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [sample, setSample] = useState<string>(s.defaultSample);
  const [size, setSize] = useState(48);
  const [features, setFeatures] = useState<string[]>([]);
  const [shown, setShown] = useState(PAGE);
  const nextId = useRef(1);

  const active = entries.find((entry) => entry.id === activeId) ?? null;
  const view: View = !active
    ? { status: 'idle' }
    : result?.id === active.id
      ? result.view
      : { status: 'loading' };

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let face: FontFace | null = null;
    const settle = (settled: Settled) => setResult({ id: active.id, view: settled });
    void (async () => {
      try {
        const bytes = new Uint8Array(await active.file.arrayBuffer());
        controller.signal.throwIfAborted();
        const report = await worker.run((api) => api.inspectFont(bytes), controller.signal);
        const family = code`font-preview-${active.id}`;
        const registered = await registerFace(family, bytes);
        if (controller.signal.aborted) {
          if (registered) document.fonts.delete(registered);
          return;
        }
        face = registered;
        settle({ status: 'ready', report, file: active.file, family: face ? family : null });
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        settle({ status: 'error', error });
      }
    })();
    return () => {
      controller.abort();
      if (face) document.fonts.delete(face);
    };
  }, [active]);

  const select = (id: number | null) => {
    setActiveId(id);
    setFeatures([]);
    setShown(PAGE);
  };

  const onFiles = (files: File[]) => {
    const held = entries.reduce((sum, entry) => sum + entry.file.size, 0);
    const intake = admit(files, { count: entries.length, bytes: held });
    setMessages([...intake.refused, ...intake.warnings]);
    if (intake.accepted.length === 0) return;
    const added = intake.accepted.map((file) => ({ id: nextId.current++, file }));
    setEntries((current) => [...current, ...added]);
    select(added[0]?.id ?? null);
  };

  const remove = (id: number) => {
    const rest = entries.filter((entry) => entry.id !== id);
    setEntries(rest);
    if (id === activeId) select(rest[0]?.id ?? null);
  };

  const settled = result?.view;
  const readout = useMemo(
    () =>
      settled?.status === 'ready'
        ? buildReadout(settled.report, settled.file.name, settled.file.size)
        : null,
    [settled],
  );

  const fontStyle =
    view.status === 'ready' && view.family
      ? {
          fontFamily: code`"${view.family}", system-ui, sans-serif`,
          fontFeatureSettings: featureSettings(features),
        }
      : undefined;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept ?? []}
        onFiles={onFiles}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={entries.length > 0}
      />
      {messages.map((message) => (
        <Notice key={message} tone="warn" role="alert">
          {message}
        </Notice>
      ))}

      {entries.length > 0 && active ? (
        <div className="flex items-end gap-2">
          <Select
            className="min-w-0 flex-1"
            label={s.font}
            value={String(active.id)}
            onChange={(value) => select(Number(value))}
            options={entries.map((entry) => ({ value: String(entry.id), label: entry.file.name }))}
          />
          <IconButton
            label={s.remove}
            icon={<Trash2 aria-hidden="true" className="size-4" />}
            onClick={() => remove(active.id)}
          />
        </div>
      ) : null}

      {view.status === 'idle' ? (
        <EmptyState icon={<Type aria-hidden="true" />} title={s.emptyTitle}>
          {s.emptyText}
        </EmptyState>
      ) : null}

      {view.status === 'loading' ? <ProgressBar value={null} label={s.reading} /> : null}

      {view.status === 'error' ? <ErrorNotice error={view.error} /> : null}

      {view.status === 'ready' && readout ? (
        <>
          {view.family === null ? (
            <Notice tone="warn" role="status">
              {s.previewRefused}
            </Notice>
          ) : null}

          <Pane title={s.specimen}>
            <div className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_16rem]">
                <TextInput
                  label={s.sampleText}
                  value={sample}
                  onChange={setSample}
                  maxLength={500}
                />
                <Slider
                  label={s.size}
                  value={size}
                  onChange={setSize}
                  min={8}
                  max={160}
                  step={1}
                  unit={s.px}
                />
              </div>
              <p
                className="leading-tight break-words text-ink"
                style={{ ...fontStyle, fontSize: `${size}px` }}
              >
                {sample}
              </p>
              <div className="flex flex-col gap-1 text-ink" style={fontStyle}>
                <p className="text-2xl break-words">{s.alphabetUpper}</p>
                <p className="text-2xl break-words">{s.alphabetLower}</p>
                <p className="text-2xl break-words">{s.digits}</p>
              </div>
              <ul className="flex flex-col gap-2 border-t border-line pt-4">
                {WATERFALL.map((px) => (
                  <li key={px} className="flex items-baseline gap-3 overflow-hidden">
                    <span className="w-10 shrink-0 text-right text-xs text-ink-soft tabular-nums">
                      {px}
                    </span>
                    <span
                      className="truncate text-ink"
                      style={{ ...fontStyle, fontSize: `${px}px` }}
                    >
                      {sample}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Pane>

          <Pane title={s.features}>
            {view.report.features.length === 0 ? (
              <p className="text-sm text-ink-soft">{s.noFeatures}</p>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-ink-soft">{s.featuresHint}</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {view.report.features.map((tag) => (
                    <Toggle
                      key={tag}
                      label={s.featureLabel(tag, s.featureName(tag))}
                      checked={features.includes(tag)}
                      onChange={(on) =>
                        setFeatures((current) =>
                          on ? [...current, tag] : current.filter((item) => item !== tag),
                        )
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </Pane>

          <Pane
            title={s.characters}
            footer={s.shownOf(
              Math.min(shown, view.report.codePoints.length),
              view.report.codePoints.length,
            )}
          >
            {view.report.codePoints.length === 0 ? (
              <p className="text-sm text-ink-soft">{s.noCharacters}</p>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-ink-soft">{s.charactersHint}</p>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1">
                  {view.report.codePoints.slice(0, shown).map((point) => (
                    <li
                      key={point}
                      className="flex flex-col items-center gap-1 rounded-sm border border-line bg-surface px-1 py-2"
                    >
                      <span className="text-2xl leading-none text-ink" style={fontStyle}>
                        {displayCharacter(point) || ' '}
                      </span>
                      <span className="font-mono text-[0.65rem] text-ink-soft">
                        {codePointLabel(point)}
                      </span>
                    </li>
                  ))}
                </ul>
                {shown < view.report.codePoints.length ? (
                  <div>
                    <Button onClick={() => setShown((count) => count + PAGE)}>{s.showMore}</Button>
                  </div>
                ) : null}
              </div>
            )}
          </Pane>

          <Pane title={s.details}>
            <Readout data={readout} />
          </Pane>
        </>
      ) : null}
    </ToolLayout>
  );
}
