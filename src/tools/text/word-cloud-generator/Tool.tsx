'use client';

import { Cloud as CloudIcon, Download, Eraser, Shuffle, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/download';
import type { ToolError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Readout,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import { layoutCloud, type Cloud } from './cloud';
import { paintCloud } from './draw';
import { buildSvg, lowContrast, pictureAlt, wordTable, type PictureStyle } from './logic';
import { fields } from './options';
import { s } from './strings';
import type { WordsWorkerApi } from './words.worker';

/*
 * A custom layout: the tool needs a large text input, options, a picture and
 * a table side by side, which no shell offers. Words are counted in a worker,
 * so a whole book can be pasted; the layout itself needs a canvas to measure
 * the words, so it runs here, a few words at a time.
 */

const worker = createWorkerClient<WordsWorkerApi>(
  () => new Worker(new URL('./words.worker.ts', import.meta.url), { type: 'module' }),
);

function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

export default function WordCloudGenerator() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [seed, setSeed] = useState(1);
  const [exportError, setExportError] = useState<unknown>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { source, stopWords, numbers, minCount, maxWords, exclude } = values;
  const countJob = useMemo(
    () => ({ text, options: { source, stopWords, numbers, minCount, maxWords, exclude } }),
    [text, source, stopWords, numbers, minCount, maxWords, exclude],
  );
  const counting = useLiveResult(
    countJob,
    async (job, signal) => {
      if (job.text.trim() === '') return null;
      return worker.run((api) => api.countWords(job.text, job.options), signal);
    },
    250,
  );
  const counted = counting.outcome?.ok ? counting.outcome.value : null;

  const { shape, rotation, scale, largest, palette, font, bold, size } = values;
  const layoutJob = useMemo(
    () => ({
      words: counted?.words ?? [],
      options: { shape, rotation, scale, largest, palette, font, bold, size },
      seed,
    }),
    [counted, shape, rotation, scale, largest, palette, font, bold, size, seed],
  );
  const placing = useLiveResult(
    layoutJob,
    (job, signal) => layoutCloud(job.words, job.options, job.seed, signal),
    50,
  );
  const cloud: Cloud | null =
    placing.outcome?.ok && placing.outcome.value.placed.length > 0 ? placing.outcome.value : null;

  const background = values.transparent ? null : values.background;
  const style: PictureStyle | null = useMemo(
    () =>
      cloud
        ? {
            width: cloud.width,
            height: cloud.height,
            background,
            font: cloud.font,
            bold: cloud.bold,
          }
        : null,
    [cloud, background],
  );

  const hasCloud = cloud !== null;
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => releaseCanvas(canvas);
  }, [hasCloud]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cloud || !style) return;
    if (canvas.width !== cloud.width) canvas.width = cloud.width;
    if (canvas.height !== cloud.height) canvas.height = cloud.height;
    const context = canvas.getContext('2d');
    if (context) paintCloud(context, cloud.placed, style);
  }, [cloud, style]);

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  async function savePng() {
    if (!cloud || !style) return;
    setExportError(null);
    try {
      const canvas = createCanvas(cloud.width, cloud.height);
      let blob: Blob;
      try {
        paintCloud(context2d(canvas), cloud.placed, style);
        blob = await canvasToBlob(canvas, 'image/png');
      } finally {
        releaseCanvas(canvas);
      }
      downloadBlob(blob, 'word-cloud.png');
    } catch (error) {
      setExportError(error);
    }
  }

  function saveSvg() {
    if (!cloud || !style) return;
    const svg = buildSvg(cloud.placed, style);
    downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'word-cloud.svg');
  }

  const error =
    counting.outcome && !counting.outcome.ok
      ? counting.outcome.error
      : placing.outcome && !placing.outcome.ok
        ? placing.outcome.error
        : null;
  const busy = text.trim() !== '' && (counting.pending || placing.pending);
  const noneLeft = counted !== null && counted.words.length === 0;
  const missed = placing.outcome?.ok ? placing.outcome.value.missed.length : 0;
  const smaller = cloud ? cloud.placed.filter((word) => word.smaller).length : 0;
  const status = cloud ? s.placedSummary(cloud.placed.length, cloud.placed.length + missed) : '';

  return (
    <ToolLayout>
      <Pane
        title={s.inputTitle}
        flush
        actions={
          <>
            <IconButton
              label={s.loadSample}
              icon={<Sparkles aria-hidden="true" />}
              onClick={() => {
                set('source', 'text');
                take(s.sample);
              }}
            />
            <IconButton
              label={s.clearText}
              icon={<Eraser aria-hidden="true" />}
              disabled={!text}
              onClick={() => take('')}
            />
          </>
        }
        footer={counted ? <span>{s.countedSummary(counted.total, counted.distinct)}</span> : null}
      >
        <TextArea
          label={s.inputLabel}
          hideLabel
          bare
          mono={values.source === 'list'}
          value={text}
          onChange={take}
          placeholder={values.source === 'list' ? s.inputPlaceholderList : s.inputPlaceholderText}
          className="h-40 lg:h-48"
        />
      </Pane>
      {refusal ? <ErrorNotice error={refusal} /> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <Pane title={s.optionsTitle}>
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.pictureTitle}
            className="min-w-0"
            actions={
              <Button
                size="sm"
                variant="ghost"
                icon={<Shuffle aria-hidden="true" />}
                disabled={!cloud}
                title={s.shuffleHint}
                onClick={() => setSeed(newSeed())}
              >
                {s.shuffle}
              </Button>
            }
            footer={status ? <span>{status}</span> : undefined}
          >
            <div className="flex flex-col gap-3">
              {error ? (
                <ErrorNotice error={error} />
              ) : cloud && style ? (
                <>
                  <canvas
                    ref={canvasRef}
                    width={cloud.width}
                    height={cloud.height}
                    role="img"
                    aria-label={pictureAlt(cloud.placed)}
                    className="h-auto w-full max-w-full rounded-md border border-line"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      icon={<Download aria-hidden="true" />}
                      onClick={() => void savePng()}
                    >
                      {s.downloadPng}
                    </Button>
                    <Button icon={<Download aria-hidden="true" />} onClick={saveSvg}>
                      {s.downloadSvg}
                    </Button>
                  </div>
                </>
              ) : busy ? (
                <div className="flex items-center gap-2 text-sm text-ink-soft">
                  <Spinner />
                  <span>{counting.pending ? s.counting : s.placing}</span>
                </div>
              ) : noneLeft ? (
                <Notice tone="warn">{s.noWordsLeft}</Notice>
              ) : (
                <EmptyState icon={<CloudIcon aria-hidden="true" />} title={s.emptyTitle}>
                  {s.emptyText}
                </EmptyState>
              )}
              {style && lowContrast(values.palette, style.background) ? (
                <Notice tone="warn">{s.lowContrast}</Notice>
              ) : null}
              {cloud && smaller > 0 ? <Notice tone="warn">{s.drawnSmaller(smaller)}</Notice> : null}
              {cloud && missed > 0 ? <Notice tone="warn">{s.notFit(missed)}</Notice> : null}
              {exportError ? <ErrorNotice error={exportError} /> : null}
            </div>
          </Pane>

          {cloud && counted ? (
            <Pane title={s.wordsTitle}>
              <Readout
                data={{
                  sections: [
                    {
                      kind: 'table',
                      columns: [s.wordColumn, s.countColumn, s.shownColumn],
                      rows: wordTable(cloud.words, cloud.placed),
                      numeric: [1],
                    },
                    {
                      kind: 'note',
                      tone: 'info',
                      text: s.tableNote(cloud.words.length, counted.distinct),
                    },
                  ],
                }}
              />
            </Pane>
          ) : null}
        </div>
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>
    </ToolLayout>
  );
}
