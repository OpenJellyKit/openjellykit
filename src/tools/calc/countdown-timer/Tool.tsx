'use client';

import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Chime,
  countdownProgress,
  formatRemaining,
  idleCountdown,
  pauseCountdown,
  remainingMs,
  resumeCountdown,
  settleCountdown,
  startCountdown,
  type Countdown,
} from '@/engines/timer-clock';
import {
  Button,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import { durationFrom, PRESET_MINUTES } from './logic';
import { fields } from './options';
import { s } from './strings';

function setDuration(minutes: number, seconds: number): number | undefined {
  try {
    return durationFrom(minutes, seconds);
  } catch {
    return undefined;
  }
}

export default function CountdownTimer() {
  const { values, set, patch } = useFieldValues(fields, { persist: 'hash' });
  const [countdown, setCountdown] = useState<Countdown>(() => idleCountdown(0));
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<unknown>();
  const [soundError, setSoundError] = useState<unknown>();
  const chime = useRef<Chime | null>(null);
  const cancelAlarm = useRef<(() => void) | null>(null);

  const running = countdown.status === 'running';
  const active = running || countdown.status === 'paused';

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      setCountdown((current) => settleCountdown(current, time));
    };
    const timer = setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [running]);

  useEffect(
    () => () => {
      cancelAlarm.current?.();
      chime.current?.close();
    },
    [],
  );

  const shown =
    countdown.status === 'idle'
      ? (setDuration(values.minutes, values.seconds) ?? 0)
      : remainingMs(countdown, now);
  const display = formatRemaining(shown);

  // The tab title carries the time left, so it can be read from another tab.
  const originalTitle = useRef<string | null>(null);
  useEffect(() => {
    originalTitle.current ??= document.title;
    const base = originalTitle.current;
    if (running) document.title = s.tabTitle(display, base);
    else if (countdown.status === 'done') document.title = s.tabDone(base);
    else document.title = base;
  }, [running, countdown.status, display]);
  useEffect(
    () => () => {
      if (originalTitle.current !== null) document.title = originalTitle.current;
    },
    [],
  );

  function disarm() {
    cancelAlarm.current?.();
    cancelAlarm.current = null;
  }

  // Must run inside the click handler: browsers only start audio after a gesture.
  function arm(leftMs: number, sound: boolean) {
    disarm();
    if (!sound) return;
    try {
      chime.current ??= new Chime();
      chime.current.unlock();
      cancelAlarm.current = chime.current.schedule(leftMs);
      setSoundError(undefined);
    } catch (caught) {
      setSoundError(caught);
    }
  }

  function start() {
    let duration: number;
    try {
      duration = durationFrom(values.minutes, values.seconds);
    } catch (caught) {
      setError(caught);
      return;
    }
    setError(undefined);
    const time = Date.now();
    setNow(time);
    setCountdown(startCountdown(duration, time));
    arm(duration, values.sound);
  }

  function pause() {
    const time = Date.now();
    disarm();
    setNow(time);
    setCountdown(pauseCountdown(countdown, time));
  }

  function resume() {
    const time = Date.now();
    const next = resumeCountdown(countdown, time);
    setNow(time);
    setCountdown(next);
    arm(remainingMs(next, time), values.sound);
  }

  function reset() {
    disarm();
    setCountdown(idleCountdown(0));
  }

  const status =
    countdown.status === 'done' ? s.done : countdown.status === 'paused' ? s.paused : '';

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Pane title={s.setTitle}>
          <FieldsForm
            fields={fields}
            values={values}
            layout="stack"
            onChange={(key, value) => {
              set(key, value);
              if (countdown.status === 'done') setCountdown(idleCountdown(0));
              if (key === 'sound' && running) {
                arm(remainingMs(countdown, Date.now()), value === true);
              }
            }}
          />
          <fieldset className="mt-4" disabled={active}>
            <legend className="text-sm font-medium text-ink">{s.presets}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESET_MINUTES.map((minutes) => (
                <Button
                  key={minutes}
                  size="sm"
                  onClick={() => {
                    setError(undefined);
                    setCountdown(idleCountdown(0));
                    patch({ minutes, seconds: 0 });
                  }}
                >
                  {s.preset(minutes)}
                </Button>
              ))}
            </div>
          </fieldset>
        </Pane>
        <Pane title={s.timerTitle}>
          <div className="flex flex-col items-center gap-4 py-4">
            <p
              role="timer"
              aria-label={s.remaining}
              className="text-6xl font-semibold text-ink tabular sm:text-7xl"
            >
              {display}
            </p>
            <ProgressBar
              className="w-full"
              value={countdown.status === 'idle' ? 0 : countdownProgress(countdown, now)}
              label={s.progress}
            />
            <div className="flex flex-wrap justify-center gap-2">
              {running ? (
                <Button
                  size="lg"
                  icon={<Pause aria-hidden="true" className="size-5" />}
                  onClick={pause}
                >
                  {s.pause}
                </Button>
              ) : countdown.status === 'paused' ? (
                <Button
                  size="lg"
                  variant="primary"
                  icon={<Play aria-hidden="true" className="size-5" />}
                  onClick={resume}
                >
                  {s.resume}
                </Button>
              ) : (
                <Button
                  size="lg"
                  variant="primary"
                  icon={<Play aria-hidden="true" className="size-5" />}
                  onClick={start}
                >
                  {s.start}
                </Button>
              )}
              <Button
                size="lg"
                icon={<RotateCcw aria-hidden="true" className="size-5" />}
                onClick={reset}
                disabled={countdown.status === 'idle'}
              >
                {s.reset}
              </Button>
            </div>
            <p role="status" className="min-h-6 text-base font-medium text-ink">
              {status}
            </p>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
          {soundError ? <ErrorNotice error={soundError} className="mt-3" /> : null}
          <Notice tone="neutral" className="mt-3">
            {s.background}
          </Notice>
        </Pane>
      </div>
    </ToolLayout>
  );
}
