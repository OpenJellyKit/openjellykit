import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/pomodoro-timer', {
  settingsTitle: 'Settings',
  focus: 'Focus length',
  shortBreak: 'Short break length',
  longBreak: 'Long break length',
  every: 'Long break after',
  everyUnit: 'focus sessions',
  minutes: 'min',
  sound: 'Play a sound when a phase ends',
  auto: 'Start the next phase automatically',
  timerTitle: 'Timer',
  phaseFocus: 'Focus',
  phaseShort: 'Short break',
  phaseLong: 'Long break',
  remaining: (phase: string) => `${phase}: time remaining`,
  progress: 'Phase progress',
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  skip: 'Skip to next phase',
  reset: 'Reset all',
  completed: (count: number) =>
    count === 1 ? '1 focus session completed' : `${count} focus sessions completed`,
  untilLong: (count: number) =>
    count === 1 ? 'Long break after the next session' : `Long break after ${count} more sessions`,
  ended: (phase: string, next: string) => `${phase} is over. Next: ${next}.`,
  notifyTitle: (phase: string) => `${phase} is over`,
  notifyBody: (next: string) => `Next: ${next}.`,
  notifications: 'Notifications',
  enableNotifications: 'Turn on notifications',
  notificationsOn: 'Notifications are on. One appears when a phase ends.',
  notificationsDenied:
    'Notifications are blocked for this site. Allow them in your browser’s site settings to use them.',
  notificationsUnsupported: 'This browser does not offer notifications to web pages.',
  notificationsFailed:
    'This browser would not show the notification. On some phones only installed apps can show them; the sound and the on-screen message still work.',
  wholeMinutes: 'Phase lengths must be whole minutes from 1 to 180.',
  everyRange: 'The long break comes after 1 to 12 focus sessions.',
  tabTitle: (time: string, phase: string, title: string) => `${time} ${phase} · ${title}`,
  background:
    'The end-of-phase sound is scheduled on the audio clock so it plays on time in a background tab. In a hidden tab the display and notifications may lag by up to a minute; the timing itself stays exact.',
});
