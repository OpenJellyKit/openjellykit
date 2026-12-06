import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'stopwatch',
  category: 'calc',
  title: 'Stopwatch',
  description:
    'A precise online stopwatch with laps, split times, fastest and slowest lap markers, and CSV export of your laps.',
  intro:
    'Start, stop and carry on as often as you need; the time shows to a hundredth of a second. Press Lap while it runs to record a split: each lap’s own time and the running total are listed, newest first, with the fastest and slowest laps labelled.\n\nWhen you are done, download the laps as a CSV file that opens in any spreadsheet, with times both as clock readings and as plain seconds. A session holds up to 999 laps.',
  keywords: [
    'lap timer',
    'split timer',
    'online stopwatch',
    'chronometer',
    'time laps',
    'race timer',
    'interval timing',
    'csv laps',
    'reaction time',
  ],
  related: [
    'calc/countdown-timer',
    'calc/pomodoro-timer',
    'calc/running-pace-calculator',
    'calc/time-calculator',
  ],
  produces: { kinds: ['text/csv'] },
  howItWorks: [
    'Time is measured with the browser’s monotonic high-resolution clock, which is not affected by changes to your system clock.',
    'Elapsed time is the time banked from earlier runs plus the time since the last Start, so it stays exact even when the display updates slowly in a background tab.',
    'A split is the total at the moment you press Lap; a lap time is the difference from the previous split.',
  ],
  faq: [
    {
      q: 'How precise is it?',
      a: 'The clock itself resolves well below a millisecond, and the display shows hundredths. In practice the limit is how quickly you press the button, which is usually a tenth of a second or more.',
    },
    {
      q: 'Does it keep running in a background tab?',
      a: 'Yes. The display may pause while the tab is hidden, but the time is worked out from the clock, so it is right when you come back. Closing or reloading the page clears it.',
    },
    {
      q: 'What is in the CSV file?',
      a: 'One row per lap with its number, lap time, split time, and the same two times in seconds to three decimals, ready for a spreadsheet.',
    },
  ],
});
