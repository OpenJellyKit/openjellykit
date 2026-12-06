'use client';

import { ChevronLeft, ChevronRight, Eraser, Map as MapIcon, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import {
  Dropzone,
  EmptyState,
  ErrorNotice,
  IconButton,
  Pane,
  Readout,
  TextArea,
  ToolLayout,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import { featureReadout, parseGeoJson, summaryReadout } from './logic';
import { MapCanvas } from './MapCanvas';
import { s } from './strings';

/*
 * A text input, a map and a report side by side: no shell has a canvas that
 * answers the pointer, so this is composed from the UI kit, applying the limits
 * from meta.ts to typed, pasted and dropped input itself.
 */

export default function GeojsonViewer() {
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [fileLabel, setFileLabel] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const job = useMemo(() => ({ text }), [text]);
  const { outcome } = useLiveResult(job, (current) =>
    current.text.trim() ? parseGeoJson(current.text) : null,
  );
  const parsed = outcome?.ok ? outcome.value : null;
  const summary = useMemo(() => (parsed ? summaryReadout(parsed) : null), [parsed]);

  const total = parsed?.features.length ?? 0;
  const position =
    parsed && selected !== null ? parsed.features.findIndex((f) => f.index === selected) : -1;
  const shownIndex = hovered ?? selected;
  const shown =
    parsed && shownIndex !== null ? parsed.features.find((f) => f.index === shownIndex) : undefined;
  const shownPosition = shown && parsed ? parsed.features.indexOf(shown) : -1;

  function take(next: string, label: string | null) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setText(next);
    setFileLabel(label);
    setSelected(null);
    setHovered(null);
  }

  async function takeFile(file: File) {
    const tooLarge = checkTextFile(file);
    if (tooLarge) {
      setRefusal(tooLarge);
      return;
    }
    try {
      take(await file.text(), s.fileLoaded(file.name, formatBytes(file.size)));
    } catch {
      setRefusal(new ToolError(s.unreadable(file.name)));
    }
  }

  function step(delta: number) {
    if (!parsed || total === 0) return;
    const from = position < 0 ? (delta > 0 ? -1 : 0) : position;
    const next = (from + delta + total) % total;
    setSelected(parsed.features[next]?.index ?? null);
  }

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.inputTitle}
            flush
            actions={
              <div className="flex items-center gap-0.5">
                <IconButton
                  label={s.loadSample}
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => take(s.sample, null)}
                />
                <IconButton
                  label={s.clear}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={!text}
                  onClick={() => {
                    take('', null);
                    setRefusal(null);
                  }}
                />
              </div>
            }
            footer={fileLabel ?? undefined}
          >
            <TextArea
              label={s.inputLabel}
              hideLabel
              bare
              value={text}
              onChange={(next) => take(next, null)}
              placeholder={s.inputPlaceholder}
              className="h-56 lg:h-80"
            />
          </Pane>
          <Dropzone
            compact
            multiple={false}
            accept={runtime?.files?.accept}
            title={s.dropFile}
            onFiles={(files) => {
              const [file] = files;
              if (file) void takeFile(file);
            }}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
        </div>

        <Pane title={s.mapTitle}>
          {outcome && !outcome.ok ? (
            <ErrorNotice error={outcome.error} />
          ) : parsed && text ? (
            <div className="flex flex-col gap-3">
              <MapCanvas
                parsed={parsed}
                active={shownIndex}
                onHover={setHovered}
                onSelect={setSelected}
              />
              <div className="flex flex-wrap items-center gap-2">
                <IconButton
                  label={s.previous}
                  icon={<ChevronLeft aria-hidden="true" />}
                  variant="secondary"
                  disabled={total === 0}
                  onClick={() => step(-1)}
                />
                <IconButton
                  label={s.next}
                  icon={<ChevronRight aria-hidden="true" />}
                  variant="secondary"
                  disabled={total === 0}
                  onClick={() => step(1)}
                />
                <p className="min-w-0 flex-1 text-sm text-ink-soft" aria-live="polite">
                  {shown
                    ? shown.label
                      ? s.featureNamed(shownPosition + 1, total, shown.label)
                      : s.featureOf(shownPosition + 1, total)
                    : total > 0
                      ? s.pointerHint
                      : s.noneSelected}
                </p>
              </div>
              {shown ? <Readout data={featureReadout(shown)} /> : null}
            </div>
          ) : (
            <EmptyState icon={<MapIcon aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyHint}
            </EmptyState>
          )}
        </Pane>
      </div>

      {summary && text ? (
        <Pane title={s.checkTitle}>
          <Readout data={summary} />
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
