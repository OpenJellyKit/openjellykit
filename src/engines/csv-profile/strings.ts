import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/csv-profile', {
  noCsv: 'There is no CSV to read.',
  quotingProblem: 'This CSV has a quoting problem.',
  quotingDetail: (message: string, row: number | null) =>
    row === null ? message : `${message} (row ${row})`,
});
