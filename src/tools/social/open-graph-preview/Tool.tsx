'use client';

import { Eraser, ImageIcon, ScanSearch, Sparkles } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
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
import { cardReadout, prefersLargeImage, readCard, type Card } from './logic';
import { s } from './strings';

/*
 * The readout is ordinary, but the three card previews are not something the
 * inspector shell can draw, so this tool is composed from the UI kit. It has
 * no options, so there is nothing for useFieldValues to hold; useInputLimits
 * applies the limits in meta.ts to pasted text and to opened files.
 */

function ImageBox({ card, className }: { card: Card; className: string }) {
  return (
    <div
      role="img"
      aria-label={card.image ? s.imagePlaceholder(card.image) : s.noImage}
      className={`flex min-w-0 flex-col items-center justify-center gap-1 overflow-hidden bg-sunken p-2 text-center text-ink-faint ${className}`}
    >
      <ImageIcon aria-hidden="true" className="size-6 shrink-0" />
      <span className="w-full truncate font-mono text-2xs">{card.image || s.noImage}</span>
    </div>
  );
}

function Frame({ label, card, children }: { label: string; card: Card; children: ReactNode }) {
  return (
    <figure
      aria-label={s.cardLabel(label, card.title || s.untitled)}
      className="flex flex-col gap-2"
    >
      <figcaption className="label-caps text-ink-faint">{label}</figcaption>
      {children}
    </figure>
  );
}

function Previews({ card }: { card: Card }) {
  const large = prefersLargeImage(card);
  const title = card.title || s.untitled;
  const host = card.host || s.unknownSite;
  return (
    <div className="flex flex-col gap-6">
      <Frame label={s.feed} card={card}>
        <div className="max-w-lg overflow-hidden rounded-lg border border-line bg-surface">
          {large ? <ImageBox card={card} className="aspect-[1.91/1] w-full" /> : null}
          <div className="flex gap-3 p-3">
            {large ? null : <ImageBox card={card} className="size-20 shrink-0 rounded-md" />}
            <div className="min-w-0">
              <p className="truncate text-xs text-ink-faint uppercase">{host}</p>
              <p className="line-clamp-2 font-semibold break-words text-ink">{title}</p>
              {card.description ? (
                <p className="line-clamp-2 text-sm break-words text-ink-soft">{card.description}</p>
              ) : null}
            </div>
          </div>
        </div>
      </Frame>

      <Frame label={s.chat} card={card}>
        <div className="flex max-w-lg gap-3 rounded-md border-l-4 border-line-strong bg-sunken py-2 pr-2 pl-3">
          <div className="min-w-0 flex-1">
            {card.siteName ? (
              <p className="truncate text-xs text-ink-soft">{card.siteName}</p>
            ) : null}
            <p className="line-clamp-2 font-semibold break-words text-accent-text">{title}</p>
            {card.description ? (
              <p className="line-clamp-3 text-sm break-words text-ink-soft">{card.description}</p>
            ) : null}
            {large ? (
              <ImageBox card={card} className="mt-2 aspect-[1.91/1] w-full max-w-xs rounded-md" />
            ) : null}
          </div>
          {card.image && !large ? (
            <ImageBox card={card} className="size-16 shrink-0 rounded-md" />
          ) : null}
        </div>
      </Frame>

      <Frame label={s.search} card={card}>
        <div className="max-w-xl">
          <p className="truncate text-sm text-ink-soft">{host}</p>
          <p className="line-clamp-1 text-lg break-words text-accent-text">{title}</p>
          {card.description ? (
            <p className="line-clamp-2 text-sm break-words text-ink-soft">{card.description}</p>
          ) : null}
        </div>
      </Frame>

      {card.image ? <p className="text-xs text-ink-faint">{s.imageNote}</p> : null}
    </div>
  );
}

export default function OpenGraphPreview() {
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [html, setHtml] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);

  const job = useMemo(() => ({ html }), [html]);
  const { outcome } = useLiveResult(
    job,
    (current) => (current.html.trim() ? readCard(current.html) : null),
    200,
  );

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setHtml(next);
  }

  async function open(file: File | undefined) {
    if (!file) return;
    const tooLarge = checkTextFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    take(await readText(file));
  }

  const card = outcome?.ok ? outcome.value : null;

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <Pane
          title={s.inputTitle}
          flush
          actions={
            <>
              <IconButton
                label={s.loadSample}
                icon={<Sparkles aria-hidden="true" />}
                onClick={() => take(s.sample)}
              />
              <IconButton
                label={s.clear}
                icon={<Eraser aria-hidden="true" />}
                disabled={!html}
                onClick={() => {
                  setHtml('');
                  setRefusal(null);
                }}
              />
            </>
          }
        >
          <TextArea
            label={s.inputLabel}
            hideLabel
            bare
            value={html}
            onChange={take}
            placeholder={s.inputPlaceholder}
            className="h-72"
          />
        </Pane>
        <Dropzone
          accept={runtime?.files?.accept ?? ['text/html', '.html', '.htm']}
          multiple={false}
          compact
          title={s.openFile}
          onFiles={([file]) => void open(file)}
        />
        {refusal ? <ErrorNotice error={refusal} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.previewsTitle}>
          {outcome && !outcome.ok ? (
            <ErrorNotice error={outcome.error} />
          ) : card ? (
            <Previews card={card} />
          ) : (
            <EmptyState icon={<ScanSearch aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyHint}
            </EmptyState>
          )}
        </Pane>
        {card ? (
          <Pane title={s.tagsTitle}>
            <Readout data={cardReadout(card)} />
          </Pane>
        ) : null}
      </div>
    </ToolLayout>
  );
}
