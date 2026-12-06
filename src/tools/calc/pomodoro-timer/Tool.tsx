'use client';

import { Bell, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Chime,
  countdownProgress,
  formatRemaining,
  pauseCountdown,
  remainingMs,
  resumeCountdown,
  startCountdown,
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
import {
  advance,
  initialCycle,
  nextPhase,
  PHASE_LABELS,
  phaseMs,
  readSettings,
  sessionsUntilLong,
  type Cycle,
  type Phase,
  type Settings,
} from './logic';
import { fields } from './options';
import { s } from './strings';

type Permission = NotificationPermission | 'unsupported';

function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

const FALLBACK: Settings = { focus: 25, short: 5, long: 15, every: 4 };

export default function PomodoroTimer() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  let settings: Settings | undefined;
  let settingsError: unknown;
  try {
    settings = readSettings(values);
  } catch (caught) {
    settingsError = caught;
  }

  const [cycle, setCycleState] = useState<Cycle>(() => initialCycle(settings ?? FALLBACK));
  const cycleRef = useRef(cycle);
  const [now, setNow] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const [soundError, setSoundError] = useState<unknown>();
  const [permission, setPermission] = useState<Permission>(() =>
    notificationsSupported() ? Notification.permission : 'unsupported',
  );
  const [notifyFailed, setNotifyFailed] = useState(false);
  const chime = useRef<Chime | null>(null);
  const cancelAlarm = useRef<(() => void) | null>(null);

  // The ticking effect reads the latest choices without restarting.
  const latest = useRef({ settings, sound: values.sound, auto: values.auto, permission });
  useEffect(() => {
    latest.current = { settings, sound: values.sound, auto: values.auto, permission };
  });

  function setCycle(next: Cycle) {
    cycleRef.current = next;
    setCycleState(next);
  }

  function disarm() {
    cancelAlarm.current?.();
    cancelAlarm.current = null;
  }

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

  function notify(ended: Phase, next: Phase) {
    if (latest.current.permission !== 'granted') return;
    try {
      new Notification(s.notifyTitle(PHASE_LABELS[ended]), {
        body: s.notifyBody(PHASE_LABELS[next]),
        tag: 'pomodoro',
      });
    } catch {
      setNotifyFailed(true);
    }
  }

  const running = cycle.countdown.status === 'running';

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const current = latest.current;
      if (!current.settings) return;
      const result = advance(cycleRef.current, time, current.settings, current.auto);
      const last = result.ended.at(-1);
      if (last === undefined) return;
      setCycle(result.cycle);
      setAnnouncement(s.ended(PHASE_LABELS[last], PHASE_LABELS[result.cycle.phase]));
      notify(last, result.cycle.phase);
      if (result.cycle.countdown.status === 'running') {
        arm(remainingMs(result.cycle.countdown, time), current.sound);
      } else {
        disarm();
      }
    };
    const timer = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
    // arm, disarm and notify only touch refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(
    () => () => {
      cancelAlarm.current?.();
      chime.current?.close();
    },
    [],
  );

  const idleLength = settings ? phaseMs(cycle.phase, settings) : cycle.countdown.durationMs;
  const left = cycle.countdown.status === 'idle' ? idleLength : remainingMs(cycle.countdown, now);
  const display = formatRemaining(left);
  const phaseLabel = PHASE_LABELS[cycle.phase];

  const originalTitle = useRef<string | null>(null);
  useEffect(() => {
    originalTitle.current ??= document.title;
    document.title = running
      ? s.tabTitle(display, phaseLabel, originalTitle.current)
      : originalTitle.current;
  }, [running, display, phaseLabel]);
  useEffect(
    () => () => {
      if (originalTitle.current !== null) document.title = originalTitle.current;
    },
    [],
  );

  function start() {
    if (!settings) return;
    const time = Date.now();
    const length = phaseMs(cycle.phase, settings);
    setNow(time);
    setAnnouncement('');
    setCycle({ ...cycle, countdown: startCountdown(length, time) });
    arm(length, values.sound);
  }

  function pause() {
    const time = Date.now();
    disarm();
    setNow(time);
    setCycle({ ...cycle, countdown: pauseCountdown(cycle.countdown, time) });
  }

  function resume() {
    const time = Date.now();
    const countdown = resumeCountdown(cycle.countdown, time);
    setNow(time);
    setCycle({ ...cycle, countdown });
    arm(remainingMs(countdown, time), values.sound);
  }

  function skip() {
    if (!settings) return;
    const time = Date.now();
    const next = nextPhase(cycle, time, settings, running);
    setNow(time);
    setCycle(next);
    setAnnouncement(s.ended(phaseLabel, PHASE_LABELS[next.phase]));
    if (running) arm(remainingMs(next.countdown, time), values.sound);
    else disarm();
  }

  function resetAll() {
    disarm();
    setAnnouncement('');
    setCycle(initialCycle(settings ?? FALLBACK));
  }

  async function enableNotifications() {
    if (!notificationsSupported()) return;
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      setNotifyFailed(true);
    }
  }

  const countdownStatus = cycle.countdown.status;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Pane title={s.timerTitle}>
          <div className="flex flex-col items-center gap-4 py-4">
            <p className="text-lg font-medium text-ink-soft">{phaseLabel}</p>
            <p
              role="timer"
              aria-label={s.remaining(phaseLabel)}
              className="text-6xl font-semibold text-ink tabular sm:text-7xl"
            >
              {display}
            </p>
            <ProgressBar
              className="w-full"
              value={countdownStatus === 'idle' ? 0 : countdownProgress(cycle.countdown, now)}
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
              ) : countdownStatus === 'paused' ? (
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
                  disabled={!settings}
                  onClick={start}
                >
                  {s.start}
                </Button>
              )}
              <Button
                size="lg"
                icon={<SkipForward aria-hidden="true" className="size-5" />}
                disabled={!settings}
                onClick={skip}
              >
                {s.skip}
              </Button>
              <Button
                size="lg"
                variant="ghost"
                icon={<RotateCcw aria-hidden="true" className="size-5" />}
                onClick={resetAll}
              >
                {s.reset}
              </Button>
            </div>
            <div className="text-center text-sm text-ink-soft">
              <p>{s.completed(cycle.completedFocus)}</p>
              {settings ? (
                <p>{s.untilLong(sessionsUntilLong(cycle.completedFocus, settings))}</p>
              ) : null}
            </div>
            <p role="status" className="min-h-6 text-base font-medium text-ink">
              {announcement}
            </p>
          </div>
          {soundError ? <ErrorNotice error={soundError} className="mt-3" /> : null}
          <Notice tone="neutral" className="mt-3">
            {s.background}
          </Notice>
        </Pane>
        <Pane title={s.settingsTitle}>
          <FieldsForm
            fields={fields}
            values={values}
            layout="stack"
            onChange={(key, value) => {
              set(key, value);
              if (key === 'sound' && running) {
                arm(remainingMs(cycle.countdown, Date.now()), value === true);
              }
            }}
          />
          {settingsError ? <ErrorNotice error={settingsError} className="mt-3" /> : null}
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-sm font-medium text-ink">{s.notifications}</p>
            {permission === 'unsupported' ? (
              <p className="mt-1 text-sm text-ink-soft">{s.notificationsUnsupported}</p>
            ) : permission === 'granted' ? (
              <p className="mt-1 text-sm text-ink-soft">{s.notificationsOn}</p>
            ) : permission === 'denied' ? (
              <p className="mt-1 text-sm text-ink-soft">{s.notificationsDenied}</p>
            ) : (
              <Button
                className="mt-2"
                size="sm"
                icon={<Bell aria-hidden="true" className="size-4" />}
                onClick={() => void enableNotifications()}
              >
                {s.enableNotifications}
              </Button>
            )}
            {notifyFailed ? (
              <Notice tone="warn" className="mt-2">
                {s.notificationsFailed}
              </Notice>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
