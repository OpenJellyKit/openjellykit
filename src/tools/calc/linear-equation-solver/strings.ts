import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/linear-equation-solver', {
  mode: 'Enter the system as',
  equations: 'Equations',
  matrix: 'Augmented matrix',
  equationsLabel: 'Equations',
  equationsHelp:
    'One equation per line, such as 2x + 3y = 7. Coefficients can be whole numbers, decimals or fractions (1/2x).',
  equationsPlaceholder: 'x + y = 10\nx - y = 2',
  matrixLabel: 'Augmented matrix [A | b]',
  matrixHelp:
    'One equation per row: the coefficients, then the right-hand side last. The unknowns are named x₁, x₂, ….',
  matrixPlaceholder: '1 1 10\n1 -1 2',
  style: 'Show numbers as',
  fractions: 'Fractions',
  decimals: 'Decimals',
  inputTitle: 'System of equations',
  resultTitle: 'Solution',

  noEquations: 'Enter at least one equation.',
  tooManyEquations: (max: number) => `Enter at most ${max} equations.`,
  tooManyUnknowns: (max: number) => `A system can have at most ${max} unknowns.`,
  noUnknowns: 'These equations have no unknowns. Use letters such as x and y for them.',
  equals: (line: number) => `Equation ${line} needs exactly one equals sign (=).`,
  emptySide: (line: number) => `One side of equation ${line} is empty.`,
  badTerm: (line: number, term: string) =>
    `Equation ${line}: “${term}” is not a term this solver can read.`,
  termForms:
    'Write each side as a sum of terms such as 3x, -y, 0.5z, 2/3w or a plain number. Brackets and powers are not linear terms.',
  matrixTooNarrow:
    'An augmented matrix needs at least two columns: the coefficients, then the right-hand side.',
  inMatrix: 'The augmented matrix could not be read.',

  summaryUnique: (values: string) => `One solution: ${values}`,
  summaryInfinite: (free: number) =>
    `Infinitely many solutions, with ${pluralize(free, 'free variable')}.`,
  summaryNone: 'No solution: the equations contradict each other.',
  freeValue: 'Any number (free)',
  general: 'General solution',
  generalNote:
    'Choose any values for the free variables; the other unknowns then follow from the formulas above.',
  contradiction: (row: string) =>
    `Elimination produced the row ${row}, which says 0 equals a non-zero number. No values satisfy every equation at once.`,
  rankCoefficients: 'Rank of A',
  rankAugmented: 'Rank of [A | b]',
  unknowns: 'Unknowns',
  steps: 'Gauss–Jordan elimination steps',
  start: 'Start',
  reduced: 'Reduced row echelon form',
  noSteps: 'Already in reduced row echelon form.',
  stepSwap: (a: number, b: number) => `R${a} ↔ R${b}`,
  stepScale: (row: number, factor: string) => `R${row} → (${factor}) × R${row}`,
  stepAdd: (target: number, factor: string, source: number) =>
    `R${target} → R${target} + ${factor} × R${source}`,
  stepSubtract: (target: number, factor: string, source: number) =>
    `R${target} → R${target} − ${factor} × R${source}`,
  stepAddRow: (target: number, source: number) => `R${target} → R${target} + R${source}`,
  stepSubtractRow: (target: number, source: number) => `R${target} → R${target} − R${source}`,
  numberTooLong: (line: number) =>
    `Equation ${line} has a number with too many digits. Keep each number to 15 digits.`,
  roundedNote: (places: number) =>
    `Decimals are rounded to ${places} places; the elimination itself is exact.`,
});
