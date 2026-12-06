'use client';

import { Eraser, Sparkles, Type } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import {
  CopyButton,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import { FONTS } from './fonts';
import { describeChar, makeBanner } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout rather than the generator shell: a banner is several lines
 * whose spaces matter, so it needs a block that keeps them and scrolls sideways
 * instead of wrapping, and the chosen font's credit has to sit beside the
 * options.
 */

const DRAWN_WITH = {
  ascii: s.drawnWithAscii,
  blocks: s.drawnWithBlocks,
  braille: s.drawnWithBraille,
} as const;

export default function AsciiArtBanner() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [text, setText] = useState(s.sample);
  const [refusal, setRefusal] = useState<ToolError | null>(null);

  const job = useMemo(() => ({ text, values }), [text, values]);
  const { outcome, pending } = useLiveResult(job, (current) =>
    makeBanner(current.text, current.values),
  );

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  const banner = outcome?.ok ? outcome.value : null;
  const art = banner?.art ?? '';
  const font = FONTS[values.font];
  const status = banner && art ? s.ready(banner.lines, banner.columns) : '';

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
      <Pane
        title={s.optionsTitle}
        actions={
          <>
            <IconButton
              label={s.loadSample}
              icon={<Sparkles aria-hidden="true" />}
              onClick={() => take(s.sample)}
            />
            <IconButton
              label={s.clearText}
              icon={<Eraser aria-hidden="true" />}
              disabled={!text}
              onClick={() => take('')}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextArea
            label={s.textLabel}
            value={text}
            onChange={take}
            placeholder={s.textPlaceholder}
            mono={false}
            rows={3}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
          <p className="text-xs leading-relaxed text-ink-soft">
            {font.credit} {DRAWN_WITH[font.drawsWith]}
          </p>
        </div>
      </Pane>

      <Pane
        title={s.resultTitle}
        className="min-w-0"
        actions={
          <>
            <CopyButton text={art} variant="ghost" disabled={!art} />
            <DownloadButton
              filename="banner.txt"
              content={art}
              label={s.downloadLabel}
              disabled={!art}
            />
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {outcome && !outcome.ok ? (
            <ErrorNotice error={outcome.error} />
          ) : art ? (
            <pre
              role="img"
              aria-label={s.resultLabel(banner?.reading ?? '')}
              tabIndex={0}
              className="max-w-full overflow-x-auto rounded-md border border-line bg-sunken p-3 font-mono text-sm leading-tight whitespace-pre text-ink"
            >
              {art}
            </pre>
          ) : pending ? (
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <Spinner />
              <span>{s.drawing}</span>
            </div>
          ) : (
            <EmptyState icon={<Type aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyText}
            </EmptyState>
          )}
          {banner && banner.missing.length > 0 ? (
            <Notice tone="warn">
              {s.leftOut(banner.missing.length, banner.missing.map(describeChar).join(' '))}
            </Notice>
          ) : null}
        </div>
      </Pane>

      <p role="status" className="sr-only">
        {status}
      </p>
    </ToolLayout>
  );
}
