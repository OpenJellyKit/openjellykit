'use client';

import { useState } from 'react';
import { cx } from '@/lib/cx';

export type ProgressBarProps = {
  /** 0 to 1. Omit (or pass null) for an indeterminate bar. */
  value?: number | null;
  /** Accessible name, e.g. the file being processed. */
  label: string;
  className?: string;
};

/**
 * A progress bar that moves smoothly between the values it is given and never
 * runs backwards: it shows the furthest point reached since it last had a
 * known length, so a job that reports a smaller figure than before holds the
 * bar where it is. With no value it shows work of unknown length.
 *
 * The fill is moved with `transform`, at a steady rate (progress is a
 * measurement, not a gesture, so it has no easing). To start a bar again from
 * nothing for a new job, give it a new `key`.
 */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const given =
    typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
  const [peak, setPeak] = useState(given);
  let shown = given;
  if (given === null) {
    if (peak !== null) setPeak(null);
  } else if (peak === null || given > peak) {
    setPeak(given);
  } else {
    shown = peak;
  }
  const percent = shown === null ? undefined : Math.round(shown * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cx(
        'h-1.5 w-full overflow-hidden rounded-full bg-sunken inset-shadow-well',
        className,
      )}
    >
      {percent === undefined ? (
        <div className="progress-run h-full rounded-full bg-accent" />
      ) : (
        <div
          data-progress-fill
          className="h-full w-full rounded-full bg-accent transition-transform duration-(--motion-short) ease-linear"
          style={{ transform: `translateX(${percent - 100}%)` }}
        />
      )}
    </div>
  );
}
