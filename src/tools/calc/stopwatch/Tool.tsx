'use client';

import { Flag, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, DownloadButton, EmptyState, ErrorNotice, Pane, ToolLayout } from '@/ui';
import {
  clockText,
  elapsed,
  INITIAL_WATCH,
  isRunning,
  lapRows,
  lapsCsv,
  lapWatch,
  startWatch,
  stopWatch,
  type Watch,
} from './logic';
import { s } from './strings';

export default function Stopwatch() {
  const [watch, setWatch] = useState<Watch>(INITIAL_WATCH);
  const [now, setNow] = useState(() => performance.now());
  const [error, setError] = useState<unknown>();
  const [announcement, setAnnouncement] = useState('');
  const running = isRunning(watch);

  useEffect(() => {
    if (!running) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running]);

  const total = elapsed(watch, now);
  const rows = lapRows(watch.splits).reverse();

  function toggle() {
    const time = performance.now();
    setNow(time);
    setError(undefined);
    if (running) {
      const stopped = stopWatch(watch, time);
      setWatch(stopped);
      setAnnouncement(s.stopped(clockText(stopped.banked)));
    } else {
      setWatch(startWatch(watch, time));
      setAnnouncement(s.running);
    }
  }

  function lap() {
    const time = performance.now();
    try {
      const next = lapWatch(watch, time);
      setWatch(next);
      const last = lapRows(next.splits).at(-1);
      if (last) setAnnouncement(s.lapped(last.index, clockText(last.lap)));
    } catch (caught) {
      setError(caught);
    }
  }

  function reset() {
    setWatch(INITIAL_WATCH);
    setError(undefined);
    setAnnouncement('');
  }

  return (
    <ToolLayout>
      <Pane title={s.title}>
        <div className="flex flex-col items-center gap-5 py-4">
          <p
            role="timer"
            aria-label={s.elapsed}
            className="text-5xl font-semibold text-ink tabular sm:text-7xl"
          >
            {clockText(total)}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              size="lg"
              variant={running ? 'secondary' : 'primary'}
              icon={
                running ? (
                  <Pause aria-hidden="true" className="size-5" />
                ) : (
                  <Play aria-hidden="true" className="size-5" />
                )
              }
              onClick={toggle}
            >
              {running ? s.stop : s.start}
            </Button>
            {running ? (
              <Button size="lg" icon={<Flag aria-hidden="true" className="size-5" />} onClick={lap}>
                {s.lap}
              </Button>
            ) : (
              <Button
                size="lg"
                icon={<RotateCcw aria-hidden="true" className="size-5" />}
                disabled={total === 0 && watch.splits.length === 0}
                onClick={reset}
              >
                {s.reset}
              </Button>
            )}
          </div>
          <p role="status" className="sr-only">
            {announcement}
          </p>
          {error ? <ErrorNotice error={error} /> : null}
          <p className="text-center text-xs text-ink-faint">{s.precision}</p>
        </div>
      </Pane>
      <Pane
        title={s.lapsTitle}
        actions={
          <DownloadButton
            filename="laps.csv"
            type="text/csv"
            content={() => lapsCsv(watch.splits)}
            label={s.download}
            disabled={watch.splits.length === 0}
          />
        }
        footer={s.lapCount(watch.splits.length)}
      >
        {rows.length === 0 ? (
          <EmptyState title={s.noLaps}>{s.noLapsHint}</EmptyState>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-ink-soft">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {s.columnLap}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    {s.columnLapTime}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    {s.columnSplit}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {s.columnNote}
                  </th>
                </tr>
              </thead>
              <tbody className="tabular">
                {rows.map((row) => (
                  <tr key={row.index} className="border-t border-line">
                    <td className="py-2 pr-3">{row.index}</td>
                    <td className="py-2 pr-3 text-right">{clockText(row.lap)}</td>
                    <td className="py-2 pr-3 text-right text-ink-soft">{clockText(row.split)}</td>
                    <td className="py-2">
                      {row.mark === 'fastest' ? (
                        <Badge tone="ok">{s.fastest}</Badge>
                      ) : row.mark === 'slowest' ? (
                        <Badge tone="warn">{s.slowest}</Badge>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Pane>
    </ToolLayout>
  );
}
