import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'running-pace-calculator',
  category: 'calc',
  title: 'Running Pace Calculator',
  description:
    'Solve for running pace, finish time or distance, and predict your times for the mile, 5K, 10K, half and full marathon.',
  intro:
    'Give any two of distance, time and pace and the calculator fills in the third, in kilometres or miles. Every result shows pace per kilometre and per mile, speed in km/h and mph, and the finish time.\n\nFrom the same run it predicts times for the common race distances with the Riegel formula, along with the pace you would need to hold for each. Quick buttons fill in the standard race distances.',
  keywords: [
    'pace calculator',
    'min per km',
    'min per mile',
    'marathon pace',
    'race time predictor',
    'riegel',
    '5k pace',
    '10k pace',
    'half marathon',
    'running speed',
    'finish time',
  ],
  related: [
    'calc/calorie-calculator',
    'calc/stopwatch',
    'calc/speed-converter',
    'calc/length-converter',
    'calc/time-calculator',
  ],
  howItWorks: [
    'Pace is time divided by distance; time is pace multiplied by distance; distance is time divided by pace. A mile is exactly 1.609344 km.',
    'Times and paces take hours:minutes:seconds or minutes:seconds; a single number is read as minutes. Results are rounded to the nearest second.',
    'Predictions use Peter Riegel’s formula, T2 = T1 × (D2 ÷ D1)^1.06, which assumes a little slowing as the distance grows.',
  ],
  faq: [
    {
      q: 'How accurate are the race predictions?',
      a: 'They are a reasonable guide when you have trained for the longer race. Without enough endurance work the marathon prediction is usually too fast, and predictions from very short efforts are less reliable.',
    },
    {
      q: 'Why does the half marathon show 21.0975 km?',
      a: 'That is the official distance: exactly half of the marathon’s 42.195 km. Using the rounded 21.1 km would add a few seconds.',
    },
    {
      q: 'Can I use it for walking or cycling?',
      a: 'The pace, time and distance arithmetic works for any activity. The race predictions are tuned to running and do not suit cycling.',
    },
  ],
  limits: { maxTextBytes: 64 },
});
