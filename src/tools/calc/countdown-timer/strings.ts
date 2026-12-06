import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/countdown-timer', {
  setTitle: 'Set the timer',
  minutes: 'Minutes',
  seconds: 'Seconds',
  sound: 'Sound the alarm when time is up',
  presets: 'Quick presets',
  preset: (minutes: number) => `${minutes} min`,
  timerTitle: 'Timer',
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  reset: 'Reset',
  remaining: 'Time remaining',
  progress: 'Time used',
  done: 'Time is up.',
  paused: 'Paused.',
  enterDuration: 'Set a time of at least one second.',
  tooLong: 'The timer runs for up to 24 hours.',
  wholeNumbers: 'Minutes and seconds must be whole numbers, zero or more.',
  tabTitle: (remaining: string, title: string) => `${remaining} · ${title}`,
  tabDone: (title: string) => `Time is up · ${title}`,
  background:
    'The alarm is scheduled on the audio clock when you press Start, so it sounds on time even in a background tab. Keep the page open; phones may silence it when the screen locks.',
});
