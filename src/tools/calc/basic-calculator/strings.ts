import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('calc/basic-calculator', {
  calculator: 'Calculator',
  keypad: 'Keypad',

  plusSign: '+',
  minusSign: '−',
  timesSign: '×',
  divideSign: '÷',
  plus: 'Plus',
  minus: 'Minus',
  times: 'Times',
  dividedBy: 'Divided by',
  equalsSign: '=',
  equals: 'Equals',
  percentSign: '%',
  percent: 'Percent',
  signChangeSign: '±',
  signChange: 'Change sign',
  pointSign: '.',
  point: 'Decimal point',
  digit: (digit: string) => `Digit ${digit}`,
  clearAllSign: 'C',
  clearAll: 'C, clear all',
  clearEntrySign: 'CE',
  clearEntry: 'CE, clear entry',
  backspace: 'Delete last digit',
  memoryClearSign: 'MC',
  memoryClear: 'MC, memory clear',
  memoryRecallSign: 'MR',
  memoryRecall: 'MR, memory recall',
  memoryAddSign: 'M+',
  memoryAdd: 'M+, memory add',
  memorySubtractSign: 'M−',
  memorySubtract: 'M−, memory subtract',

  pending: (left: string, operator: string) => `${left} ${operator}`,
  memoryShown: (value: string) => `Memory: ${value}`,
  memoryEmpty: 'Memory empty',
  copyResult: 'Copy result',

  divideByZero: 'Cannot divide by zero',
  tooLarge: 'The result is too large to show',

  saidResult: (value: string) => `Result ${value}`,
  saidMemory: (value: string) => `Memory holds ${value}`,
  saidMemoryCleared: 'Memory cleared',
  saidCleared: 'Cleared',

  tape: 'Tape',
  tapeLine: (left: string, operator: string, right: string, result: string) =>
    `${left} ${operator} ${right} = ${result}`,
  copyTape: 'Copy tape',
  clearTape: 'Clear tape',
  tapeEmptyTitle: 'No sums yet',
  tapeEmpty: 'Each sum you finish with = is listed here, ready to copy.',
  tapeNote: 'The tape and the memory last until you leave or reload this page.',

  keyboardTitle: 'Keyboard',
  keyboardHelp:
    'Type digits and + − * / to calculate. Enter or = gives the result, % works a percentage, Backspace deletes a digit, Delete clears the entry, Esc clears all and F9 changes the sign.',
});
