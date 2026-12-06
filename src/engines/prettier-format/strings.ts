import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/prettier-format', {
  cssInvalid: 'This CSS could not be read, so it was not formatted.',
  htmlInvalid: 'This HTML could not be read, so it was not formatted.',
  javascriptInvalid: 'This JavaScript could not be read, so it was not formatted.',
  typescriptInvalid: 'This TypeScript could not be read, so it was not formatted.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
});
