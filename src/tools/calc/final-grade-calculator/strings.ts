import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/final-grade-calculator', {
  formTitle: 'Your course',
  resultTitle: 'Score needed on the final',
  current: 'Current grade',
  currentHelp: 'Your grade in the course so far, before the final.',
  weight: 'Final exam weight',
  weightHelp: 'The share of the course grade the final counts for.',
  target: 'Grade you want',
  percentUnit: '%',
  currentRange: 'The current grade must be from 0 to 200%.',
  weightRange: 'The final’s weight must be more than 0% and at most 100%.',
  targetRange: 'The grade you want must be from 0 to 200%.',
  percent: (value: string) => `${value}%`,
  summaryNeed: (score: string, target: string) =>
    `You need at least ${score} on the final to finish with ${target}.`,
  summaryOver: (score: string, target: string) =>
    `Reaching ${target} would take ${score} on the final, more than full marks.`,
  summarySecured: (target: string) =>
    `You finish with at least ${target} even with 0 on the final.`,
  needed: 'Needed on the final',
  withFull: 'With 100% on the final',
  withZero: 'With 0% on the final',
  courseGrade: 'Course grade',
  tableTitle: 'Other targets',
  columnTarget: 'Course grade',
  columnNeeded: 'Needed on the final',
  columnVerdict: 'Within reach',
  letterTarget: (letter: string, value: string) => `${letter} (${value})`,
  yourTarget: (value: string) => `${value} (your target)`,
  reachable: 'Yes',
  secured: 'Already secured',
  impossible: 'Needs more than 100%',
  tableNote:
    'The letter targets use the common 90, 80, 70 and 60 percent cut-offs. Your course may use others. Scores needed are rounded up to the next tenth.',
});
