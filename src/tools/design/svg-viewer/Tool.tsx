'use client';

import { Eraser, ImageIcon, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { ToolError } from '@/lib/errors';
import { cx } from '@/lib/cx';
import {
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  Readout,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import { inspectSvg, svgDataUrl, svgReadout, type SvgInfo } from './logic';
import { fields } from './options';
import { s } from './strings';

const BACKGROUNDS = { checker: 'checker', light: 'bg-white', dark: 'bg-black' } as const;

export default function SvgViewer() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkText, checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const { outcome: live } = useLiveResult(
    text,
    async (current) => (current.trim() ? await inspectSvg(current) : null),
    150,
  );
  // A cleared box shows the empty state at once, not the last result while the delay runs.
  const hasText = Boolean(text.trim());
  const info: SvgInfo | null = hasText && live?.ok ? live.value : null;
  const failure: unknown = hasText && live && !live.ok ? live.error : null;

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    take(await file.text());
  }

  const scale = values.zoom === 'fit' ? null : Number(values.zoom) / 100;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => take(s.sample)}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!text}
            onClick={() => {
              setText('');
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Dropzone
            compact
            accept={runtime?.files?.accept}
            onFiles={(files) => void open(files)}
            title={s.dropTitle}
            hint={s.dropHint}
          />
          <Pane title={s.code} flush>
            <TextArea
              label={s.codeLabel}
              hideLabel
              bare
              mono
              value={text}
              onChange={take}
              placeholder={s.placeholder}
              className="h-64 lg:h-96"
            />
          </Pane>
          {refusal ? <ErrorNotice error={refusal} /> : null}
        </div>

        <Pane title={s.preview}>
          {info ? (
            <div
              className={cx(
                'flex max-h-[32rem] min-h-48 overflow-auto rounded-md border border-line p-4',
                BACKGROUNDS[values.background],
              )}
            >
              {/* An <img> never runs the SVG's scripts or fetches what it links to. */}
              <img
                src={svgDataUrl(info.source)}
                alt={s.previewAlt(String(Math.round(info.width)), String(Math.round(info.height)))}
                width={Math.round(info.width)}
                height={Math.round(info.height)}
                className={cx('m-auto shrink-0', scale === null && 'h-auto max-w-full')}
                style={
                  scale === null
                    ? undefined
                    : { width: `${info.width * scale}px`, height: `${info.height * scale}px` }
                }
              />
            </div>
          ) : failure ? (
            <ErrorNotice error={failure} />
          ) : (
            <EmptyState icon={<ImageIcon aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyText}
            </EmptyState>
          )}
        </Pane>
      </div>

      {info ? (
        <Pane title={s.details}>
          <Readout data={svgReadout(info)} />
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
