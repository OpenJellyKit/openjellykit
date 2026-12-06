import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'matrix-calculator',
  category: 'calc',
  title: 'Matrix Calculator',
  description:
    'Add, subtract, multiply, transpose, invert and raise matrices to powers, and find determinants, rank and eigenvalues exactly.',
  intro:
    'Type or paste one or two matrices, one row per line, and choose what to do with them: add, subtract or multiply them, transpose or invert A, raise it to a power, or find its determinant, rank, eigenvalues and eigenvectors. Entries can be whole numbers, decimals or fractions such as 3/4.\n\nEvery calculation except the eigenvalues is done in exact fractions, so a singular matrix has a determinant of exactly 0 and an inverse comes out as fractions rather than long decimals. Rational eigenvalues are exact too; irrational and complex ones are rounded to 15 significant digits. Matrices can be up to 10 × 10.',
  keywords: [
    'determinant',
    'inverse matrix',
    'eigenvalues',
    'eigenvectors',
    'matrix multiplication',
    'transpose',
    'rank',
    'linear algebra',
    'characteristic polynomial',
    'matrix power',
  ],
  related: [
    'calc/linear-equation-solver',
    'calc/fraction-calculator',
    'calc/quadratic-equation-solver',
    'calc/scientific-calculator',
  ],
  howItWorks: [
    'Each entry is read as an exact fraction: 0.1 is 1/10, not the nearest binary number. Sums, products, powers and transposes follow directly.',
    'The determinant is found by fraction-free elimination, and the rank and inverse by Gauss–Jordan elimination, all without rounding.',
    'For eigenvalues, the characteristic polynomial det(λI − A) is built exactly, repeated roots are separated exactly, and the roots are then found numerically and checked: a root that is a fraction is confirmed by substituting it back.',
    'Inputs are kept in the page address, so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'How do I type a matrix?',
      a: 'Put each row on its own line and separate the entries with spaces or commas, for example "1 2" then "3 4". Brackets are ignored, so [[1, 2], [3, 4]] works as well.',
    },
    {
      q: 'How large can the matrices be?',
      a: 'Up to 10 rows and 10 columns, with at most 15 digits in each numerator and denominator. Powers go up to 20.',
    },
    {
      q: 'Why do some eigenvalues show as decimals?',
      a: 'Eigenvalues that are fractions or whole numbers are shown exactly, with their eigenvectors. Irrational ones such as 2 + √2 and complex ones cannot be written as fractions, so they are rounded to 15 significant digits.',
    },
    {
      q: 'What does it mean when the matrix has no inverse?',
      a: 'Its determinant is exactly 0, so its rows are linearly dependent and no matrix multiplies it to the identity. The rank tells you how many rows are independent.',
    },
  ],
  limits: { maxTextBytes: 8192 },
});
