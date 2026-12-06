import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-random-sample', {
  mode: 'Sample size as',
  modeCount: 'Number of rows',
  modePercent: 'Percentage',
  count: 'Rows to draw',
  percent: 'Percentage of rows',
  stratify: 'Stratify by column',
  stratifyHelp:
    'Optional. Each value of this column keeps its share of the table in the sample, such as 30% Oslo, 70% Lima.',
  stratifyPlaceholder: 'region',
  keepOrder: 'Keep the original row order',
  seed: 'Seed',
  seedHelp:
    'Optional. The same seed and table always give the same sample. Empty: a fresh random draw every time.',
  seedPlaceholder: 'audit-2026-q1',
  header: 'First row is a header',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a file',
  resultLabel: 'Sample',

  noRows: 'There are no data rows to sample.',
  sampled: (drawn: number, total: number) =>
    `${pluralize(drawn, 'row')} drawn at random from ${total}.`,
  allRows: (asked: number, total: number) =>
    `${pluralize(asked, 'row')} asked for, but the table has only ${total}, so all of them are included.`,
  strata: (groups: number) => `Stratified across ${pluralize(groups, 'group')}.`,

  sample:
    'id,region,plan,monthly_spend\n' +
    '1,North,Pro,49\n' +
    '2,South,Free,0\n' +
    '3,North,Free,0\n' +
    '4,East,Team,199\n' +
    '5,South,Pro,49\n' +
    '6,North,Pro,49\n' +
    '7,East,Free,0\n' +
    '8,South,Team,199\n' +
    '9,North,Free,0\n' +
    '10,South,Pro,49\n' +
    '11,East,Pro,49\n' +
    '12,North,Team,199',
});
