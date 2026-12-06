import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'event-countdown',
  category: 'calc',
  title: 'Event Countdown',
  description:
    'A live countdown to any date and time, or a count-up since one, kept in the page address so you can share it as a link.',
  intro:
    'Name an event, pick its date and time, and watch the days, hours, minutes and seconds tick down. Once the moment passes, the display keeps counting up, so it also works for “days since” milestones.\n\nEverything about the event lives in the page address. Copy the link and anyone who opens it sees the same countdown. Choose a named time zone to fix one moment for everyone, or leave it on each viewer’s own time for events such as New Year that happen at midnight wherever you are.',
  keywords: [
    'countdown clock',
    'days until',
    'days since',
    'count up',
    'countdown to date',
    'launch countdown',
    'holiday countdown',
    'wedding countdown',
    'deadline timer',
  ],
  related: [
    'calc/countdown-timer',
    'calc/date-difference-calculator',
    'calc/time-zone-converter',
    'calc/world-clock',
    'calc/age-calculator',
  ],
  howItWorks: [
    'The date and time are read on a 24-hour clock in the zone you choose and turned into one exact moment, using the time zone rules built into your browser.',
    'Four times a second the page compares that moment with your device clock and shows the difference in whole days, hours, minutes and seconds.',
    'If your chosen time is skipped or repeated by a daylight saving change, the countdown says which time it uses.',
  ],
  faq: [
    {
      q: 'Does the countdown keep running if I close the page?',
      a: 'Nothing runs in the background, but nothing needs to: the countdown is worked out from the clock whenever the page is open, so reopening the link shows the right figure.',
    },
    {
      q: 'Why does a friend abroad see a different time left?',
      a: 'The zone is set to each viewer’s own time, so the event happens at that clock time wherever they are. Pick a named zone, for example Europe/London, to count down to one shared moment.',
    },
    {
      q: 'How accurate is it?',
      a: 'As accurate as your device clock, which is usually synchronised to within a fraction of a second. If your clock is wrong, the countdown will be too.',
    },
  ],
  limits: { maxTextBytes: 512 },
});
