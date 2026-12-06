import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/csv', {
  noCsv: 'There is no CSV to convert.',
  quotingProblem: 'This CSV has a quoting problem.',
  quotingDetail: (message: string, row: number | null) =>
    row === null ? message : `${message} (row ${row})`,
  noJson: 'There is no JSON to convert.',
  invalidJson: 'That is not valid JSON.',
  notTabular: 'This JSON cannot be laid out as a table.',
  notTabularDetail: 'Provide an array of objects, an array of arrays, or a single object.',
  mixedRowsDetail: 'Every item in the array must be an object, or every item must be an array.',
  emptyArray: 'The JSON array is empty, so there are no rows to write.',
});
