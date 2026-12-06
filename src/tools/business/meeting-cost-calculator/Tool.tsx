'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { formatClock } from '@/engines/timer-clock';
import { formatFixed, formatNumber } from '@/lib/format';
import { CalculatorShell } from '@/shells';
import { Button, Notice } from '@/ui';
import { costAfter, meetingRates, meetingReadout } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

type Clock = { running: boolean; startedAt: number; banked: number };

const IDLE: Clock = { running: false, startedAt: 0, banked: 0 };

function elapsedOf(clock: Clock, now: number): number {
  return clock.banked + (clock.running ? now - clock.startedAt : 0);
}

function LiveMeter({ values }: { values: Inputs }) {
  const [clock, setClock] = useState<Clock>(IDLE);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!clock.running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [clock.running]);

  const rates = meetingRates(values);
  const elapsed = elapsedOf(clock, now);
  const overMs = elapsed - values.minutes * 60_000;

  function start() {
    const at = Date.now();
    setNow(at);
    setClock((current) => ({ ...current, running: true, startedAt: at }));
  }

  function pause() {
    const at = Date.now();
    setNow(at);
    setClock((current) => ({ running: false, startedAt: 0, banked: elapsedOf(current, at) }));
  }

  return (
    <section aria-labelledby="meeting-live" className="rounded-lg border border-line bg-sunken p-4">
      <h3 id="meeting-live" className="label-caps text-ink-soft">
        {s.live}
      </h3>
      <p className="mt-1 text-sm text-ink-soft">{s.liveHelp}</p>
      <div className="mt-3 grid grid-cols-2 gap-4">
        <div>
          <div className="text-xs text-ink-soft">{s.elapsed}</div>
          <div role="timer" className="font-mono text-2xl text-ink tabular">
            {formatClock(elapsed, { hours: true })}
          </div>
        </div>
        <div>
          <div className="text-xs text-ink-soft">{s.soFar}</div>
          <div role="timer" className="font-mono text-2xl text-ink tabular">
            {formatFixed(costAfter(rates, elapsed), 2)}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {clock.running ? (
          <Button icon={<Pause aria-hidden="true" size={16} />} onClick={pause}>
            {s.pause}
          </Button>
        ) : (
          <Button variant="primary" icon={<Play aria-hidden="true" size={16} />} onClick={start}>
            {elapsed > 0 ? s.resume : s.start}
          </Button>
        )}
        <Button
          variant="ghost"
          icon={<RotateCcw aria-hidden="true" size={16} />}
          onClick={() => setClock(IDLE)}
          disabled={elapsed === 0 && !clock.running}
        >
          {s.reset}
        </Button>
      </div>
      {overMs >= 60_000 ? (
        <Notice tone="warn" role="status" className="mt-3">
          {s.overPlan(formatNumber(Math.floor(overMs / 60_000), 0))}
        </Notice>
      ) : null}
    </section>
  );
}

export default function MeetingCostCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.meeting}
      resultTitle={s.cost}
      compute={meetingReadout}
      resultExtra={(values) => <LiveMeter values={values} />}
    />
  );
}
