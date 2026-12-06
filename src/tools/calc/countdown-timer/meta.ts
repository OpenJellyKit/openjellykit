import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'countdown-timer',
  category: 'calc',
  title: 'Countdown Timer',
  description:
    'Set minutes and seconds, or tap a preset, and count down to an audible alarm. Pause, resume and reset at any time.',
  intro:
    'A plain kitchen-style timer in the browser. Type the minutes and seconds or pick a preset from one minute to an hour, press Start and watch the time count down, with a bar showing how much has gone. When it reaches zero an alarm sounds and the page says time is up.\n\nThe time left also appears in the tab title, so you can keep an eye on it from another tab. Timers run for up to 24 hours.',
  keywords: [
    'online timer',
    'kitchen timer',
    'alarm',
    'minute timer',
    '5 minute timer',
    '10 minute timer',
    'egg timer',
    'count down',
    'beep',
  ],
  related: ['calc/pomodoro-timer', 'calc/stopwatch', 'calc/event-countdown', 'calc/world-clock'],
  howItWorks: [
    'Pressing Start records the moment the timer should end. The display works out the time left from your device clock, so it stays right even when the browser slows a background tab down.',
    'At the same moment the alarm is scheduled on the browser’s audio clock, which keeps time independently of the page’s timers.',
    'Pausing cancels the alarm and keeps the time left; resuming schedules it again.',
  ],
  faq: [
    {
      q: 'Will the alarm sound if I switch to another tab?',
      a: 'Yes, as long as this page stays open and the alarm toggle is on. On phones the system may suspend the browser when the screen locks, which can delay or silence the alarm, so keep the screen on for anything important.',
    },
    {
      q: 'Why did I hear nothing?',
      a: 'Check that the alarm toggle is on, your device is not muted and the tab is not muted. If your browser cannot play sounds from a web page, the timer says so and still shows when time is up.',
    },
    {
      q: 'How long can a timer run?',
      a: 'From one second to 24 hours. For longer waits, or a countdown to a particular date, use the event countdown instead.',
    },
  ],
});
