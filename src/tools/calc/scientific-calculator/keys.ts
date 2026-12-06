import { code } from '@/lib/strings';
import { s } from './strings';

export type Key = {
  /** What the key shows. */
  label: string;
  /** Its accessible name. */
  name: string;
  /** Text inserted into the expression, or a command. */
  action: { insert: string; afterAnswer?: boolean } | { command: 'clear' | 'back' | 'equals' };
  primary?: boolean;
  wide?: boolean;
};

const insert = (text: string, afterAnswer = false) => ({ insert: text, afterAnswer });
const digit = (d: string): Key => ({ label: d, name: s.keyDigitName(d), action: insert(d) });

/** Five keys a row. `afterAnswer` keys continue from the last answer when the expression is empty. */
export const KEYS: Key[] = [
  { label: s.keySin, name: s.keySinName, action: insert(code`sin(`) },
  { label: s.keyCos, name: s.keyCosName, action: insert(code`cos(`) },
  { label: s.keyTan, name: s.keyTanName, action: insert(code`tan(`) },
  { label: s.keyOpen, name: s.keyOpenName, action: insert('(') },
  { label: s.keyClose, name: s.keyCloseName, action: insert(')') },

  { label: s.keyAsin, name: s.keyAsinName, action: insert(code`asin(`) },
  { label: s.keyAcos, name: s.keyAcosName, action: insert(code`acos(`) },
  { label: s.keyAtan, name: s.keyAtanName, action: insert(code`atan(`) },
  { label: s.keyLn, name: s.keyLnName, action: insert(code`ln(`) },
  { label: s.keyLog, name: s.keyLogName, action: insert(code`log(`) },

  { label: s.keySquare, name: s.keySquareName, action: insert('^2', true) },
  { label: s.keyPower, name: s.keyPowerName, action: insert('^', true) },
  { label: s.keySqrt, name: s.keySqrtName, action: insert(code`sqrt(`) },
  { label: s.keyCbrt, name: s.keyCbrtName, action: insert(code`cbrt(`) },
  { label: s.keyRoot, name: s.keyRootName, action: insert(code`root(`) },

  { label: s.keyExp, name: s.keyExpName, action: insert(code`exp(`) },
  { label: s.keyTenPower, name: s.keyTenPowerName, action: insert('10^') },
  { label: s.keyFactorial, name: s.keyFactorialName, action: insert('!', true) },
  { label: s.keyReciprocal, name: s.keyReciprocalName, action: insert('1/(') },
  { label: s.keyAbs, name: s.keyAbsName, action: insert(code`abs(`) },

  digit('7'),
  digit('8'),
  digit('9'),
  { label: s.keyBack, name: s.keyBackName, action: { command: 'back' } },
  { label: s.keyClear, name: s.keyClearName, action: { command: 'clear' } },

  digit('4'),
  digit('5'),
  digit('6'),
  { label: s.keyTimes, name: s.keyTimesName, action: insert('*', true) },
  { label: s.keyDivide, name: s.keyDivideName, action: insert('/', true) },

  digit('1'),
  digit('2'),
  digit('3'),
  { label: s.keyPlus, name: s.keyPlusName, action: insert('+', true) },
  { label: s.keyMinus, name: s.keyMinusName, action: insert('-') },

  digit('0'),
  { label: s.keyPoint, name: s.keyPointName, action: insert('.') },
  { label: s.keyPi, name: s.keyPiName, action: insert(code`pi`) },
  { label: s.keyE, name: s.keyEName, action: insert(code`e`) },
  { label: s.keyAns, name: s.keyAnsName, action: insert(code`ans`) },

  { label: s.keyComma, name: s.keyCommaName, action: insert(', ') },
  { label: s.keyPercent, name: s.keyPercentName, action: insert('%', true) },
  {
    label: s.keyEquals,
    name: s.keyEqualsName,
    action: { command: 'equals' },
    primary: true,
    wide: true,
  },
];
