import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/ohms-law', {
  voltage: 'Voltage (V)',
  current: 'Current (A)',
  resistance: 'Resistance (Ω)',
  power: 'Power (W)',
  voltageHelp: 'In volts. Prefixes work: 250m, 3.3, 1.2k.',
  currentHelp: 'In amperes. 20m is 20 mA, 150u is 150 µA.',
  resistanceHelp: 'In ohms. 4.7k is 4,700 Ω, 1M is one million.',
  powerHelp: 'In watts. 500m is half a watt.',
  placeholder: 'Leave empty to solve',
  input: 'Known values',
  result: 'All four values',
  clear: 'Clear all',
  voltageName: 'Voltage',
  currentName: 'Current',
  resistanceName: 'Resistance',
  powerName: 'Power',
  notANumber: (name: string, text: string) =>
    `${name}: “${text}” is not a number this tool can read.`,
  notANumberDetail:
    'Write digits with an optional decimal point and one SI prefix: p, n, u or µ, m, k, M, G or T. A unit symbol after it is ignored.',
  needTwo: 'Enter exactly two of the four values.',
  needTwoDetail: (count: number) =>
    count < 2
      ? 'Ohm’s law needs two known values to work out the other two.'
      : 'With more than two, the values could contradict each other. Clear the ones you want worked out.',
  resistancePositive: 'Resistance must be greater than zero.',
  resistancePositiveDetail:
    'A resistance of zero or less is not something Ohm’s law can describe: zero would be a short circuit.',
  powerPositive: 'Power must be greater than zero here.',
  powerNegative: 'Power cannot be negative for a resistor.',
  powerNegativeDetail: 'A resistor only ever turns electrical energy into heat.',
  zeroCurrent: 'With zero current the resistance cannot be worked out.',
  zeroCurrentDetail: 'No current flows through an open circuit, whatever the resistance.',
  zeroVoltage: 'With zero voltage the other values cannot be worked out.',
  zeroVoltageDetail: 'Zero volts with any power above zero would need infinite current.',
  oppositeSigns: 'Voltage and current must have the same sign.',
  oppositeSignsDetail:
    'With current flowing against the voltage, the resistance would be negative, which a resistor cannot have.',
  tooLarge: 'The result is too large to show.',
  summary: (v: string, i: string, r: string, p: string) => `${v}, ${i}, ${r}, ${p}`,
  given: 'Given',
  solved: (formula: string) => `Worked out: ${formula}`,
  exact: 'To fifteen significant figures',
  negativeNote:
    'Negative voltage and current mean they point the other way from the direction you chose. Power is always positive for a resistor.',
});
