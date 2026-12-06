'use client';

import { useEffect, useState } from 'react';
import { localZone } from '@/engines/time-zones';
import { CalculatorShell } from '@/shells';
import { countdownView, eventName, eventReadout, resolveTarget, type Target } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function Live({ target, name, zone }: { target: Target; name: string; zone: string }) {
  const now = useNow(250);
  const view = countdownView(target, now, zone);
  const heading = view.past
    ? name
      ? s.since(name)
      : s.sinceUnnamed
    : name
      ? s.until(name)
      : s.untilUnnamed;
  const units = [
    { value: view.parts.days, label: s.days },
    { value: view.parts.hours, label: s.hours },
    { value: view.parts.minutes, label: s.minutes },
    { value: view.parts.seconds, label: s.seconds },
  ];
  const arrived = view.past && now - target.instant < 60_000;

  return (
    <div className="mt-4 rounded-lg border border-line bg-sunken p-4">
      <p className="text-sm font-medium text-ink-soft">{heading}</p>
      <div
        role="timer"
        aria-label={name ? s.timerLabel(name) : s.timerLabelUnnamed}
        className="mt-3 grid grid-cols-4 gap-2 text-center"
      >
        {units.map((unit) => (
          <div key={unit.label} className="rounded-md bg-surface px-1 py-3">
            <div className="text-2xl font-semibold text-ink tabular sm:text-4xl">
              {String(unit.value).padStart(2, '0')}
            </div>
            <div className="mt-1 text-xs text-ink-soft">{unit.label}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-soft tabular">{s.calendarDays(view.calendarDays)}</p>
      <p role="status" className="mt-2 text-sm font-medium text-ink">
        {arrived ? (name ? s.arrived(name) : s.arrivedUnnamed) : ''}
      </p>
    </div>
  );
}

const viewerZone = localZone();

function LiveFor({ values }: { values: Options }) {
  let target: Target;
  try {
    target = resolveTarget(values, viewerZone);
  } catch {
    return null;
  }
  return <Live target={target} name={eventName(values)} zone={viewerZone} />;
}

export default function EventCountdown() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={(values) => eventReadout(values, viewerZone)}
      resultExtra={(values) => <LiveFor values={values} />}
    />
  );
}
