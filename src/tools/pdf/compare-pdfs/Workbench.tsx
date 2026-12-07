'use client';

import { ChevronLeft, ChevronRight, Eye, SkipForward, Type } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { isAbortError } from '@/lib/errors';
import { assertCanvasTrustworthy } from '@/lib/files';
import {
  Button,
  Card,
  ErrorNotice,
  IconButton,
  Notice,
  ProgressBar,
  Segmented,
  Toggle,
} from '@/ui';
import type { OpenedPdf } from '@/ui/pdf-stage';
import {
  headline,
  listedPages,
  nextChangedPage,
  pageVerdicts,
  stepPage,
  summarize,
  textTotals,
  TOLERANCE,
  verdictLabel,
  type PageScan,
  type PageVerdict,
  type TextComparison,
} from './logic';
import { fields, type Options } from './options';
import { pageText, scanPage } from './pages';
import { s } from './strings';
import { TextPane } from './TextPane';
import { VisualPane } from './VisualPane';
import { textWorker } from './workers';

type Texts = { a: string[]; b: string[] };

type Status =
  | { phase: 'reading'; done: number; total: number }
  | { phase: 'scanning'; page: number }
  | { phase: 'done' }
  | { phase: 'stopped' }
  | { phase: 'failed'; error: unknown };

/** The share of the progress bar given to reading text; the rest is comparing pixels. */
const READING_SHARE = 0.15;

/**
 * Reads the text of every page, then compares the pixels of each page pair, one at a time. What
 * is known so far is handed out as it arrives. Stopping keeps what was done; resuming goes on
 * from there.
 */
function useComparison(a: OpenedPdf, b: OpenedPdf) {
  const pages = Math.max(a.pageCount, b.pageCount);
  const [texts, setTexts] = useState<Texts | null>(null);
  const [scans, setScans] = useState<(PageScan | undefined)[]>([]);
  const [status, setStatus] = useState<Status>({
    phase: 'reading',
    done: 0,
    total: a.pageCount + b.pageCount,
  });
  const [attempt, setAttempt] = useState(0);
  const kept = useRef<{ texts: Texts | null; scans: (PageScan | undefined)[] }>({
    texts: null,
    scans: [],
  });
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    void (async () => {
      try {
        if (!kept.current.texts) {
          const total = a.pageCount + b.pageCount;
          const read: Texts = { a: [], b: [] };
          let done = 0;
          for (const [side, opened] of [
            ['a', a],
            ['b', b],
          ] as const) {
            for (let page = 1; page <= opened.pageCount; page += 1) {
              signal.throwIfAborted();
              setStatus({ phase: 'reading', done: (done += 1), total });
              read[side].push(await pageText(opened.pdf, page));
            }
          }
          signal.throwIfAborted();
          kept.current.texts = read;
          setTexts(read);
        }
        // Where the browser hands back other pixels than were drawn, every page would "differ".
        assertCanvasTrustworthy();
        for (let page = 1; page <= pages; page += 1) {
          if (kept.current.scans[page - 1]) continue;
          signal.throwIfAborted();
          setStatus({ phase: 'scanning', page });
          const scan = await scanPage(a.pdf, b.pdf, page, signal);
          if (signal.aborted) return;
          kept.current.scans[page - 1] = scan;
          setScans(Array.from({ length: pages }, (_, index) => kept.current.scans[index]));
        }
        setStatus({ phase: 'done' });
      } catch (error) {
        if (signal.aborted || isAbortError(error)) return;
        setStatus({ phase: 'failed', error });
      }
    })();
    return () => controller.abort();
  }, [a, b, pages, attempt]);

  return {
    pages,
    texts,
    scans,
    status,
    stop() {
      running.current?.abort();
      setStatus({ phase: 'stopped' });
    },
    resume() {
      setStatus(
        kept.current.texts
          ? { phase: 'scanning', page: kept.current.scans.filter(Boolean).length + 1 }
          : { phase: 'reading', done: 0, total: a.pageCount + b.pageCount },
      );
      setAttempt((count) => count + 1);
    },
  };
}

function Stat({
  label,
  value,
  hint,
  wide,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Takes the whole row on a narrow screen: its value is a phrase, not a count. */
  wide?: boolean;
}) {
  return (
    <div
      className={cx(
        'min-w-0 rounded-md border border-line bg-sunken/50 px-3 py-2',
        wide && 'max-lg:col-span-2',
      )}
    >
      <dt className="label-caps">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium break-words text-ink tabular">{value}</dd>
      {hint ? <dd className="text-xs text-ink-faint">{hint}</dd> : null}
    </div>
  );
}

function PagePill({
  verdict,
  current,
  onGo,
}: {
  verdict: PageVerdict;
  current: boolean;
  onGo: () => void;
}) {
  const pending =
    verdict.where === 'both' && (verdict.visual === 'pending' || verdict.text === 'pending');
  return (
    <li>
      <button
        type="button"
        data-page={verdict.page}
        data-differs={verdict.differs || undefined}
        aria-label={verdictLabel(verdict)}
        aria-current={current ? 'page' : undefined}
        title={verdictLabel(verdict)}
        onClick={onGo}
        className={cx(
          'flex h-8 min-w-9 press items-center justify-center gap-1 rounded-md border px-1.5 font-mono text-xs tabular shade pointer-coarse:h-10 pointer-coarse:min-w-10',
          verdict.differs
            ? 'border-warn/45 bg-warn-soft text-ink'
            : 'border-line bg-surface text-ink-soft hover:bg-sunken',
          pending && !verdict.differs && 'border-dashed',
          current && 'font-semibold text-ink outline-2 outline-offset-1 outline-accent',
        )}
      >
        <span>{verdict.page}</span>
        {verdict.where === 'both' ? (
          <>
            {verdict.visual === 'changed' ? (
              <Eye aria-hidden="true" className="size-3 text-warn" />
            ) : null}
            {verdict.text === 'changed' ? (
              <Type aria-hidden="true" className="size-3 text-warn" />
            ) : null}
          </>
        ) : (
          <span aria-hidden="true" className="font-semibold text-warn">
            {verdict.where === 'a' ? s.onlyA : s.onlyB}
          </span>
        )}
      </button>
    </li>
  );
}

export default function Workbench({
  a,
  b,
  values,
  set,
}: {
  a: OpenedPdf;
  b: OpenedPdf;
  values: Options;
  set: <K extends keyof Options>(key: K, value: Options[K]) => void;
}) {
  const { pages, texts, scans, status, stop, resume } = useComparison(a, b);
  const [page, setPage] = useState(1);
  const [text, setText] = useState<TextComparison | null>(null);
  const [textError, setTextError] = useState<unknown>(null);
  const { ignoreCase, ignoreWhitespace } = values;

  useEffect(() => {
    if (!texts) return;
    const controller = new AbortController();
    textWorker
      .run(
        (api) => api.compareTexts(texts.a, texts.b, { ignoreCase, ignoreWhitespace }),
        controller.signal,
      )
      .then(
        (result) => {
          if (controller.signal.aborted) return;
          setText(result);
          setTextError(null);
        },
        (error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) setTextError(error);
        },
      );
    return () => controller.abort();
  }, [texts, ignoreCase, ignoreWhitespace]);

  const tolerance = TOLERANCE[values.sensitivity];
  const verdicts = useMemo(
    () => pageVerdicts(a.pageCount, b.pageCount, scans, text?.pages ?? null, tolerance),
    [a.pageCount, b.pageCount, scans, text, tolerance],
  );
  const summary = useMemo(() => summarize(verdicts), [verdicts]);
  const totals = useMemo(() => (text ? textTotals(text) : null), [text]);
  const listed = useMemo(
    () => listedPages(verdicts, values.changedPagesOnly),
    [verdicts, values.changedPagesOnly],
  );
  const verdict = verdicts[page - 1];
  const next = nextChangedPage(verdicts, page);
  const previous = stepPage(listed, page, -1);
  const following = stepPage(listed, page, 1);

  const working = status.phase === 'reading' || status.phase === 'scanning';
  const verdictLine = headline(
    summary,
    working ? 'working' : status.phase === 'done' ? 'done' : 'stopped',
  );
  const scanned = pages - summary.visualPending;
  const fraction =
    status.phase === 'reading'
      ? (status.done / Math.max(1, status.total)) * READING_SHARE
      : status.phase === 'scanning'
        ? READING_SHARE + ((status.page - 1) / Math.max(1, pages)) * (1 - READING_SHARE)
        : 1;

  return (
    <>
      <section aria-label={s.summary}>
        <Card className="flex flex-col gap-3">
          <div role="status">
            <Notice tone={verdictLine.tone}>
              <span className="font-medium text-ink">{verdictLine.text}</span>
            </Notice>
          </div>
          {working ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <ProgressBar
                value={fraction}
                label={s.progressLabel}
                className="basis-full sm:flex-1 sm:basis-0"
              />
              <span className="min-w-0 flex-1 text-xs text-ink-faint tabular sm:flex-none">
                {status.phase === 'reading'
                  ? s.readingText(status.done, status.total)
                  : s.comparingPage(status.page, pages)}
              </span>
              <Button size="sm" onClick={stop}>
                {s.stop}
              </Button>
            </div>
          ) : null}
          {status.phase === 'stopped' ? (
            <Notice
              tone="warn"
              actions={
                <Button size="sm" onClick={resume}>
                  {s.resume}
                </Button>
              }
            >
              {s.stopped(scanned, pages)}
            </Notice>
          ) : null}
          {status.phase === 'failed' ? <ErrorNotice error={status.error} onRetry={resume} /> : null}
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat
              wide
              label={s.statPages}
              value={s.pagesLine(a.pageCount, b.pageCount)}
              hint={
                summary.onlyA > 0
                  ? s.extraInA(summary.onlyA)
                  : summary.onlyB > 0
                    ? s.extraInB(summary.onlyB)
                    : undefined
              }
            />
            <Stat
              label={s.statVisual}
              value={
                summary.visualPending > 0
                  ? s.pagesCountSoFar(summary.visual)
                  : s.pagesCount(summary.visual)
              }
            />
            <Stat
              label={s.statText}
              value={summary.textPending ? s.notYet : s.pagesCount(summary.text)}
            />
            <Stat
              wide
              label={s.statLines}
              value={totals ? s.lineTotals(totals.added, totals.removed, totals.changed) : s.notYet}
            />
          </dl>
        </Card>
      </section>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Segmented
            label={fields.mode.label}
            hideLabel
            value={values.mode}
            options={fields.mode.options}
            onChange={(mode) => set('mode', mode)}
          />
          <nav aria-label={s.pages} className="flex items-center gap-1">
            <IconButton
              label={s.previousPage}
              icon={<ChevronLeft aria-hidden="true" />}
              disabled={previous === null}
              onClick={() => previous !== null && setPage(previous)}
            />
            <p
              role="status"
              data-page-indicator=""
              className="min-w-24 px-1 text-center font-mono text-xs text-ink-soft tabular"
            >
              {s.pageOf(page, pages)}
            </p>
            <IconButton
              label={s.nextPage}
              icon={<ChevronRight aria-hidden="true" />}
              disabled={following === null}
              onClick={() => following !== null && setPage(following)}
            />
          </nav>
          <Button
            size="sm"
            icon={<SkipForward aria-hidden="true" />}
            disabled={next === null}
            onClick={() => next !== null && setPage(next)}
          >
            {s.nextChanged}
          </Button>
          <Toggle
            label={fields.changedPagesOnly.label}
            checked={values.changedPagesOnly}
            onChange={(on) => {
              set('changedPagesOnly', on);
              // The page on show stays on show unless the filter hides it and has another to offer.
              const first = listedPages(verdicts, on)[0];
              if (on && first !== undefined && !verdict?.differs) setPage(first);
            }}
          />
        </div>
        {listed.length > 0 ? (
          <ol
            aria-label={s.pages}
            className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto p-0.5"
          >
            {listed.map((number) => {
              const item = verdicts[number - 1];
              return item ? (
                <PagePill
                  key={number}
                  verdict={item}
                  current={number === page}
                  onGo={() => setPage(number)}
                />
              ) : null;
            })}
          </ol>
        ) : (
          <p className="text-sm text-ink-soft">{s.noChangedPages}</p>
        )}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1">
            <Eye aria-hidden="true" className="size-3" />
            {s.legendVisual}
          </span>
          <span className="inline-flex items-center gap-1">
            <Type aria-hidden="true" className="size-3" />
            {s.legendText}
          </span>
          {a.pageCount !== b.pageCount ? <span>{s.legendOnly}</span> : null}
        </p>
      </Card>

      {values.mode === 'visual' ? (
        <VisualPane a={a} b={b} page={page} values={values} set={set} />
      ) : (
        <TextPane
          a={a}
          b={b}
          page={page}
          values={values}
          set={set}
          text={text}
          error={textError}
          verdicts={verdicts}
        />
      )}
    </>
  );
}
