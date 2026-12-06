'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import {
  Button,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Toggle,
  useFieldValues,
} from '@/ui';
import {
  PageDesk,
  PageOutput,
  usePageDesk,
  type PageDeskState,
  type PageFeatures,
} from '@/ui/pdf-pages';
import { toggleRemoved } from '@/engines/pdf-pages';
import {
  blankPages,
  closestKept,
  failedPages,
  inkText,
  markPicks,
  pageRanges,
  removalNote,
  removalPlan,
  type PageScan,
} from './logic';
import { fields } from './options';
import { scanPages } from './scan';
import { s } from './strings';

/** A tap marks or keeps a page; pages keep their numbers because nothing moves. */
const FEATURES: PageFeatures = { tap: 'mark', remove: true };
/** Kept pages listed after the picks, for a second look. */
const CLOSEST = 5;
/** The review list stops here; the grid holds every page. */
const MAX_ROWS = 200;

type Check =
  | { status: 'waiting' }
  | { status: 'measuring'; done: number; total: number }
  | { status: 'stopped'; done: number; total: number }
  | { status: 'failed'; error: unknown }
  | { status: 'done'; scans: PageScan[] };

function BlankCheck({ desk }: { desk: PageDeskState }) {
  const { values, set } = useFieldValues(fields);
  const [check, setCheck] = useState<Check>({ status: 'waiting' });
  const [run, setRun] = useState(0);
  const source = desk.sources[0];
  const reader = source ? desk.reader(source.id) : undefined;
  const apply = useRef(desk.apply);
  useEffect(() => {
    apply.current = desk.apply;
  });
  const stopper = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!reader) return;
    const controller = new AbortController();
    let done = 0;
    scanPages(reader, {
      signal: controller.signal,
      onPage: (count, total) => {
        done = count;
        setCheck({ status: 'measuring', done: count, total });
      },
    }).then(
      (scans) => setCheck({ status: 'done', scans }),
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          setCheck({ status: 'stopped', done, total: reader.numPages });
        } else setCheck({ status: 'failed', error });
      },
    );
    stopper.current = () => controller.abort();
    return () => controller.abort();
  }, [reader, run]);

  const scans = check.status === 'done' ? check.scans : null;
  const picks = useMemo(
    () => (scans ? blankPages(scans, values.threshold) : null),
    [scans, values.threshold],
  );

  // A finished check, or a new setting, marks the pages afresh from the measurements.
  useEffect(() => {
    if (picks) apply.current((list) => markPicks(list, picks));
  }, [picks]);

  const total = desk.list.pages.length;
  const removed = desk.list.pages.filter((page) => page.removed);
  const byIndex = new Map(desk.list.pages.map((page) => [page.pageIndex, page]));
  const measures = new Map(
    (scans ?? []).flatMap((scan) => ('measure' in scan ? [[scan.pageIndex, scan.measure]] : [])),
  );
  const rows = picks && scans ? [...picks, ...closestKept(scans, values.threshold, CLOSEST)] : [];
  const failed = scans ? failedPages(scans) : [];

  let status = '';
  if (check.status === 'measuring') status = s.measuring(check.done + 1, check.total);
  else if (check.status === 'waiting') status = s.waiting;
  else if (check.status === 'stopped') status = s.stopped(check.done, check.total);
  else if (check.status === 'done') {
    status =
      removed.length === 0
        ? picks?.length === 0
          ? s.noneBlank(total)
          : s.allKept
        : removed.length === total
          ? s.allBlank(total)
          : s.marked(removed.length, total);
  }

  return (
    <div className="flex flex-col gap-4">
      <Pane title={s.checkTitle}>
        <div className="flex flex-col gap-4">
          <FieldsForm fields={fields} values={values} onChange={set} />
          <p role="status" className="text-sm text-ink">
            {status}
          </p>
          {check.status === 'measuring' ? (
            <div className="flex flex-wrap items-center gap-3">
              <ProgressBar
                label={status}
                value={check.total > 0 ? check.done / check.total : null}
                className="min-w-40 flex-1"
              />
              <Button onClick={() => stopper.current()}>{s.cancel}</Button>
            </div>
          ) : null}
          {check.status === 'stopped' || check.status === 'failed' ? (
            <div>
              <Button onClick={() => setRun((count) => count + 1)}>{s.checkAgain}</Button>
            </div>
          ) : null}
          {check.status === 'failed' ? <ErrorNotice error={check.error} /> : null}
          {failed.length > 0 ? (
            <Notice tone="warn">
              {s.failedPages(pageRanges(failed.map((index) => index + 1)))}
            </Notice>
          ) : null}
          {rows.length > 0 ? (
            <section aria-label={s.reviewTitle} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold text-ink">{s.reviewTitle}</h3>
              <p className="text-sm text-ink-soft">{s.reviewHelp}</p>
              <ul className="flex flex-col">
                {rows.slice(0, MAX_ROWS).map((pageIndex) => {
                  const entry = byIndex.get(pageIndex);
                  const measure = measures.get(pageIndex);
                  if (!entry || !measure) return null;
                  const label =
                    measure.background === 'dark'
                      ? s.removeDarkPage(pageIndex + 1)
                      : measure.background === 'coloured'
                        ? s.removeColouredPage(pageIndex + 1)
                        : s.removePage(pageIndex + 1, inkText(measure.ink));
                  return (
                    <li key={entry.id}>
                      <Toggle
                        label={label}
                        checked={entry.removed}
                        onChange={() => desk.apply((list) => toggleRemoved(list, [entry.id]))}
                      />
                    </li>
                  );
                })}
              </ul>
              {rows.length > MAX_ROWS ? (
                <p className="text-sm text-ink-soft">{s.moreRows(rows.length - MAX_ROWS)}</p>
              ) : null}
            </section>
          ) : null}
        </div>
      </Pane>
      {check.status === 'done' && removed.length > 0 ? (
        <PageOutput
          desk={desk}
          label={s.makePdf}
          note={removalNote(desk.list)}
          plan={() => removalPlan(desk.list, source?.name ?? '')}
        />
      ) : null}
    </div>
  );
}

export default function RemoveBlankPdfPages() {
  const desk = usePageDesk();
  return (
    <PageDesk desk={desk} features={FEATURES} emptyTitle={s.emptyTitle} emptyHint={s.emptyHint}>
      <BlankCheck desk={desk} />
    </PageDesk>
  );
}
