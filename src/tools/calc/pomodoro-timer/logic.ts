import {
  idleCountdown,
  MINUTE,
  settleCountdown,
  startCountdown,
  type Countdown,
} from '@/engines/timer-clock';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Phase = 'focus' | 'short' | 'long';
export type Settings = { focus: number; short: number; long: number; every: number };

export const PHASE_LABELS: Record<Phase, string> = {
  focus: s.phaseFocus,
  short: s.phaseShort,
  long: s.phaseLong,
};

/** Phase lengths in whole minutes, checked. */
export function readSettings(options: Pick<Options, keyof Settings>): Settings {
  for (const minutes of [options.focus, options.short, options.long]) {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      throw new ToolError(s.wholeMinutes);
    }
  }
  if (!Number.isInteger(options.every) || options.every < 1 || options.every > 12) {
    throw new ToolError(s.everyRange);
  }
  return { focus: options.focus, short: options.short, long: options.long, every: options.every };
}

export function phaseMs(phase: Phase, settings: Settings): number {
  return settings[phase] * MINUTE;
}

/** The phase after `phase`, given how many focus sessions are complete counting this one. */
export function phaseAfter(phase: Phase, completedFocus: number, settings: Settings): Phase {
  if (phase !== 'focus') return 'focus';
  return completedFocus % settings.every === 0 ? 'long' : 'short';
}

/** Focus sessions still to go before the next long break, counting the current one. */
export function sessionsUntilLong(completedFocus: number, settings: Settings): number {
  return settings.every - (completedFocus % settings.every);
}

export type Cycle = { phase: Phase; completedFocus: number; countdown: Countdown };

export function initialCycle(settings: Settings): Cycle {
  return {
    phase: 'focus',
    completedFocus: 0,
    countdown: idleCountdown(phaseMs('focus', settings)),
  };
}

/** Ends the current phase at `endedAt` and sets up the next, running or waiting. */
export function nextPhase(cycle: Cycle, endedAt: number, settings: Settings, auto: boolean): Cycle {
  const completedFocus = cycle.completedFocus + (cycle.phase === 'focus' ? 1 : 0);
  const phase = phaseAfter(cycle.phase, completedFocus, settings);
  const length = phaseMs(phase, settings);
  return {
    phase,
    completedFocus,
    countdown: auto ? startCountdown(length, endedAt) : idleCountdown(length),
  };
}

const MAX_CATCH_UP = 10_000;

/**
 * Brings a cycle up to `now`. Each phase that ended is recorded and, with
 * `auto`, the next starts at the moment the last one ended, not when the page
 * noticed: a tab woken late by the browser does not drift.
 */
export function advance(
  cycle: Cycle,
  now: number,
  settings: Settings,
  auto: boolean,
): { cycle: Cycle; ended: Phase[] } {
  const ended: Phase[] = [];
  let current = cycle;
  for (let step = 0; step < MAX_CATCH_UP; step++) {
    const settled = settleCountdown(current.countdown, now);
    if (settled.status !== 'done') break;
    ended.push(current.phase);
    current = nextPhase(current, settled.endedAt, settings, auto);
  }
  return { cycle: current, ended };
}
