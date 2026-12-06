import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/sleep-calculator', {
  formTitle: 'Your night',
  resultTitle: 'Suggested times',
  mode: 'I know',
  modeWake: 'When I must wake up',
  modeBed: 'When I go to bed',
  wakeAt: 'Wake-up time',
  bedAt: 'Bedtime',
  timePlaceholder: '7:00 or 7 am',
  fallAsleep: 'Time to fall asleep',
  fallAsleepHelp: 'Most people take 10 to 20 minutes.',
  cycle: 'Sleep cycle length',
  cycleHelp: 'About 90 minutes on average; it varies from person to person.',
  minutesUnit: 'min',
  clock: 'Clock',
  clock24: '24-hour',
  clock12: '12-hour',
  clock24Value: (hours: string, minutes: string) => `${hours}:${minutes}`,
  clock12Value: (hours: number, minutes: string, pm: boolean) =>
    `${hours}:${minutes} ${pm ? 'pm' : 'am'}`,
  sleepLength: (hours: number, minutes: number) =>
    minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`,
  summaryBed: (time: string, length: string) =>
    `Go to bed at ${time} for five full cycles (${length} of sleep).`,
  summaryWake: (time: string, length: string) =>
    `Set your alarm for ${time} for five full cycles (${length} of sleep).`,
  bestBedtime: 'Bedtime for 5 cycles',
  longerBedtime: 'Bedtime for 6 cycles',
  bestWake: 'Wake up after 5 cycles',
  longerWake: 'Wake up after 6 cycles',
  hintCycles: (length: string) => `${length} asleep`,
  tableTitleBed: 'Bedtimes',
  tableTitleWake: 'Wake-up times',
  columnCycles: 'Cycles',
  columnSleep: 'Sleep',
  columnBed: 'Go to bed',
  columnWake: 'Wake up',
  columnAdvice: 'Meets adult advice',
  yes: 'Yes, 7 h or more',
  no: 'No, under 7 h',
  fallAsleepRange: 'Time to fall asleep must be from 0 to 120 minutes.',
  cycleRange: 'Cycle length must be from 60 to 120 minutes.',
  disclaimer:
    'Cycle timing is a rule of thumb, not a measurement of your sleep. Adults are generally advised to sleep at least 7 hours a night. If you are often tired however long you sleep, talk to a health professional.',
});
