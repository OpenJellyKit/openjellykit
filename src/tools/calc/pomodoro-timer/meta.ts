import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pomodoro-timer',
  category: 'calc',
  title: 'Pomodoro Timer',
  description:
    'Work in focus sessions with short and long breaks (25, 5 and 15 minutes by default), with sounds, notifications and a session count.',
  intro:
    'The Pomodoro technique splits work into focused sessions separated by short breaks, with a longer break after every few sessions. Press Start and the timer runs a 25-minute focus session, then a 5-minute break, and a 15-minute break after every fourth session.\n\nEvery length is adjustable, as is how many sessions come before the long break. A sound plays when each phase ends, an optional browser notification tells you even when the tab is hidden, and a counter keeps track of the sessions you have finished. Your settings are kept in the page address, so a bookmark keeps them.',
  keywords: [
    'focus timer',
    'study timer',
    'tomato timer',
    'work timer',
    'break timer',
    'productivity',
    '25 minute timer',
    'time management',
  ],
  related: ['calc/countdown-timer', 'calc/stopwatch', 'calc/world-clock', 'calc/event-countdown'],
  howItWorks: [
    'Each phase records the moment it should end, and the display works that out from your device clock, so the time stays exact even when the browser slows a hidden tab.',
    'The end-of-phase sound is scheduled on the browser’s audio clock when the phase starts, so it plays on time.',
    'With automatic start on, the next phase begins at the exact moment the last one ended, even if the page noticed a little late. With it off, the timer waits for you.',
    'Notifications are only shown after you allow them, and only while this page is open. Nothing is sent to a server.',
  ],
  faq: [
    {
      q: 'Why are notifications late sometimes?',
      a: 'Browsers wake hidden tabs only occasionally, at worst about once a minute, and the notification appears when the page next wakes. The sound is scheduled ahead and is not delayed, and the timings themselves never drift.',
    },
    {
      q: 'Notifications do not work on my phone. Why?',
      a: 'Some mobile browsers only let installed apps show notifications. The timer says so if the browser refuses; the sound and the on-screen message still work while the page is open.',
    },
    {
      q: 'What does Skip do?',
      a: 'It ends the current phase straight away and moves on to the next one. Skipping a focus session still counts it as finished, so the long break comes when you expect it.',
    },
    {
      q: 'Is my session count saved?',
      a: 'No. It lasts as long as the page is open. Only your settings are kept, in the page address.',
    },
  ],
});
