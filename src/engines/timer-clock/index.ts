/**
 * Durations, clock-style formatting, a countdown that survives background-tab
 * throttling, and an alarm sound scheduled on the audio clock.
 *
 * A countdown never counts ticks: it keeps the moment it ends and works out
 * what is left from the current time, so a tab that the browser wakes only
 * once a minute still shows the right figure when it does.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const MAX_MS = 10_000 * HOUR;

export type DurationParts = {
  negative: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  millis: number;
};

/** Splits a duration into whole units, rounding down to the millisecond. */
export function splitDuration(ms: number): DurationParts {
  const negative = ms < 0;
  let rest = Math.floor(Math.abs(ms));
  const days = Math.floor(rest / DAY);
  rest -= days * DAY;
  const hours = Math.floor(rest / HOUR);
  rest -= hours * HOUR;
  const minutes = Math.floor(rest / MINUTE);
  rest -= minutes * MINUTE;
  const seconds = Math.floor(rest / SECOND);
  return { negative, days, hours, minutes, seconds, millis: rest - seconds * SECOND };
}

export type ClockFormat = {
  /** Add hundredths of a second: "01:02.34". */
  centis?: boolean;
  /** Always show the hours: "0:01:02". */
  hours?: boolean;
};

/**
 * "01:02", "1:01:02", "01:02.34". Hours are not wrapped into days. Values are
 * truncated, never rounded up, so a countdown does not show 00:00 while time is
 * still left and a stopwatch never shows a time it has not reached.
 */
export function formatClock(ms: number, format: ClockFormat = {}): string {
  const parts = splitDuration(ms);
  const hours = parts.days * 24 + parts.hours;
  const mm = String(parts.minutes).padStart(2, '0');
  const ss = String(parts.seconds).padStart(2, '0');
  let text = hours > 0 || format.hours ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  if (format.centis) text += `.${String(Math.floor(parts.millis / 10)).padStart(2, '0')}`;
  return parts.negative && Math.abs(ms) >= (format.centis ? 10 : SECOND) ? `−${text}` : text;
}

/** Like formatClock, but rounds remaining time up: 0.2 s left shows as 00:01. */
export function formatRemaining(ms: number, format: ClockFormat = {}): string {
  return formatClock(Math.ceil(Math.max(0, ms) / SECOND) * SECOND, format);
}

/**
 * Reads "1:02:03", "2:03", "2:03.5" or a single number. A single number is
 * seconds unless `bare` says minutes. Returns milliseconds.
 */
export function parseClock(text: string, bare: 'seconds' | 'minutes' = 'seconds'): number {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.enterADuration, { detail: s.durationShape });
  // Only the last part may carry a fraction: "2:03.5", never "1.5:30".
  const match = /^(\d{1,7})(?::(\d{1,2}))?(?::(\d{1,2}))?(\.\d{1,9})?$/.exec(trimmed);
  if (!match) throw new ToolError(s.notADuration(trimmed), { detail: s.durationShape });
  const numbers = [match[1], match[2], match[3]]
    .filter((part): part is string => part !== undefined)
    .map(Number);
  const fraction = Number(match[4] ?? 0);
  numbers[numbers.length - 1] = (numbers[numbers.length - 1] ?? 0) + fraction;
  if (numbers.slice(1).some((value) => value >= 60)) throw new ToolError(s.partTooLarge(trimmed));
  const units =
    numbers.length === 3
      ? [HOUR, MINUTE, SECOND]
      : numbers.length === 2
        ? [MINUTE, SECOND]
        : [bare === 'minutes' ? MINUTE : SECOND];
  const ms = Math.round(
    numbers.reduce((sum, value, index) => sum + value * (units[index] ?? 0), 0),
  );
  if (ms > MAX_MS) throw new ToolError(s.tooLong);
  return ms;
}

export type Countdown =
  | { status: 'idle'; durationMs: number }
  | { status: 'running'; durationMs: number; endsAt: number }
  | { status: 'paused'; durationMs: number; leftMs: number }
  | { status: 'done'; durationMs: number; endedAt: number };

export function idleCountdown(durationMs: number): Countdown {
  return { status: 'idle', durationMs: Math.max(0, durationMs) };
}

export function startCountdown(durationMs: number, now: number): Countdown {
  return { status: 'running', durationMs, endsAt: now + Math.max(0, durationMs) };
}

/** Time left, never below zero. */
export function remainingMs(countdown: Countdown, now: number): number {
  switch (countdown.status) {
    case 'idle':
      return countdown.durationMs;
    case 'running':
      return Math.max(0, countdown.endsAt - now);
    case 'paused':
      return countdown.leftMs;
    case 'done':
      return 0;
  }
}

/** A running countdown whose end has passed becomes done, ended when it was due. */
export function settleCountdown(countdown: Countdown, now: number): Countdown {
  if (countdown.status === 'running' && now >= countdown.endsAt) {
    return { status: 'done', durationMs: countdown.durationMs, endedAt: countdown.endsAt };
  }
  return countdown;
}

export function pauseCountdown(countdown: Countdown, now: number): Countdown {
  const settled = settleCountdown(countdown, now);
  if (settled.status !== 'running') return settled;
  return { status: 'paused', durationMs: settled.durationMs, leftMs: settled.endsAt - now };
}

export function resumeCountdown(countdown: Countdown, now: number): Countdown {
  if (countdown.status !== 'paused') return countdown;
  return { status: 'running', durationMs: countdown.durationMs, endsAt: now + countdown.leftMs };
}

/** Share of the countdown already used, 0 to 1. */
export function countdownProgress(countdown: Countdown, now: number): number {
  if (countdown.durationMs <= 0) return countdown.status === 'idle' ? 0 : 1;
  return 1 - remainingMs(countdown, now) / countdown.durationMs;
}

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

export function canPlaySound(): boolean {
  return audioContextClass() !== undefined;
}

/** Start times (seconds from the start of the alarm) and pitch of each beep. */
export const ALARM_BEEPS: readonly { at: number; hz: number }[] = [0, 1, 2].flatMap((round) => [
  { at: round * 0.9, hz: 880 },
  { at: round * 0.9 + 0.2, hz: 1175 },
]);
const BEEP_SECONDS = 0.14;

/**
 * An alarm on the Web Audio clock. Scheduling it ahead of time means it sounds
 * on time even when the browser throttles timers in a background tab.
 */
export class Chime {
  private context: AudioContext | undefined;

  /**
   * Call inside a click or key handler: browsers only let a page start audio in
   * response to a gesture. Throws a ToolError when the browser has no Web Audio.
   */
  unlock(): void {
    const Context = audioContextClass();
    if (!Context) throw new ToolError(s.noAudio, { detail: s.noAudioHint });
    if (!this.context || this.context.state === 'closed') {
      try {
        this.context = new Context();
      } catch (cause) {
        throw new ToolError(s.noAudio, { detail: s.noAudioHint, cause });
      }
    }
    // Resume both 'suspended' and Safari iOS 'interrupted' contexts.
    if (this.context.state !== 'running') {
      void Promise.resolve(this.context.resume()).catch(() => undefined);
    }
  }

  /** Plays the alarm `delayMs` from now. Returns a function that cancels it. */
  schedule(delayMs: number, volume = 0.25): () => void {
    const context = this.context;
    if (!context || context.state === 'closed') return () => {};
    const start = context.currentTime + Math.max(0, delayMs) / SECOND;
    const output = context.createGain();
    output.gain.value = volume;
    output.connect(context.destination);
    const oscillators = ALARM_BEEPS.map(({ at, hz }) => {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      const t = start + at;
      oscillator.type = 'sine';
      oscillator.frequency.value = hz;
      envelope.gain.setValueAtTime(0, t);
      envelope.gain.linearRampToValueAtTime(1, t + 0.01);
      envelope.gain.setValueAtTime(1, t + BEEP_SECONDS - 0.03);
      envelope.gain.linearRampToValueAtTime(0, t + BEEP_SECONDS);
      oscillator.connect(envelope).connect(output);
      oscillator.start(t);
      oscillator.stop(t + BEEP_SECONDS);
      return oscillator;
    });
    return () => {
      for (const oscillator of oscillators) {
        try {
          oscillator.stop();
        } catch {
          // Already stopped.
        }
      }
      output.disconnect();
    };
  }

  close(): void {
    const context = this.context;
    this.context = undefined;
    if (context) void Promise.resolve(context.close()).catch(() => undefined);
  }
}
