import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/csv-grid', {
  noCsv: 'There is no CSV to read.',
  quotingProblem: 'This CSV has a quoting problem.',
  quotingDetail: (message: string, row: number | null) =>
    row === null ? message : `${message} (row ${row})`,
  noColumnGiven: 'Name a column.',
  unknownColumn: (name: string) => `There is no column called “${name}”.`,
  columnOutOfRange: (index: number, count: number) =>
    `Column #${index} does not exist; this table has ${count} ${count === 1 ? 'column' : 'columns'}.`,
  columnsAre: (names: string) => `The columns are: ${names}.`,
});
