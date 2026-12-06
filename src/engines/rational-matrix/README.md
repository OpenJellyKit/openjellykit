# rational-matrix

Exact linear algebra on fractions (`Rational` from `@/engines/rational`). Used by
`calc/matrix-calculator` and `calc/linear-equation-solver`.

| Function                                                 | Does                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `parseMatrix(text, max = 10)`                            | Rows by line or `;`, entries by space, tab or comma; brackets and bars ignored.          |
| `addMatrices`, `subtractMatrices`, `multiplyMatrices`    | Exact; a size mismatch throws a `ToolError` that names both sizes.                       |
| `scaleMatrix`, `transpose`, `trace`, `identity`          |                                                                                          |
| `power(m, k)`                                            | Whole-number power by repeated squaring.                                                 |
| `determinant(m)`                                         | Fraction-free (Bareiss) elimination: a singular matrix gives exactly 0.                  |
| `rref(m, { columns?, record? })`                         | Gauss–Jordan; `columns` limits pivots (augmented systems); `record` keeps every step.    |
| `rank`, `inverse`, `nullSpace`, `integerVector`          | `inverse` throws `singular`; null-space vectors are whole numbers with no common factor. |
| `characteristicPolynomial(m)`                            | det(λI − A), monic, constant term first (Faddeev–LeVerrier on whole numbers).            |
| `eigenvalues(m)`                                         | With multiplicity; exact (`exactRe`, `exactIm`) when rational, else about 15 digits.     |
| `formatEntry`, `formatMatrix(m, style, { bar, places })` | Fractions or rounded decimals; aligned text, with an optional augmented bar.             |
| `toDouble(r)`                                            | Nearest double without overflow.                                                         |

Limits: at most `MAX_DIMENSION` (10) rows and columns, and `MAX_ENTRY_DIGITS` (15) digits in each
numerator and denominator. Eigenvalues: repeated roots are split off exactly (Yun) and real roots are
counted exactly (Sturm) while the characteristic polynomial's coefficients stay under 150 digits;
beyond that (many unrelated denominators) the roots are found numerically, each listed once per
occurrence. Real roots are always refined by a Newton step in exact arithmetic.
