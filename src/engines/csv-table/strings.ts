import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/csv-table', {
  unknownColumn: (name: string) => `There is no column called “${name}”.`,
  unknownColumnDetail: (count: number) =>
    `Use a column name from the header row, or a column number from 1 to ${count}.`,
  columnOutOfRange: (number: number, count: number) =>
    `Column ${number} does not exist: the data has ${count === 1 ? '1 column' : `${count} columns`}.`,
  numbersOnly: (name: string) =>
    `“${name}” is not a column number. Without a header row, refer to columns by number.`,
});
