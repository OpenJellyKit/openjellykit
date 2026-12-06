# decimal-notation

Numbers as their written digits: an exact `coefficient × 10^exponent` that keeps the trailing zeros
it was written with, because they carry its precision. Used by `calc/significant-figures` and
`calc/scientific-notation`.

| Function                              | Does                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `parseNumber(text)`                   | Plain, E and `× 10^n` forms (superscripts too); returns the value, its digit roles and its significant figures (a range for 1200). |
| `withoutUncertainZeros(parsed)`       | Drops the ambiguous trailing zeros of a whole number: 1200 → 12 × 10².                                                             |
| `roundSignificant(v, n, mode)`        | Exactly n significant figures; ties `half-up` (away from zero) or `half-even`.                                                     |
| `figuresOf`, `orderOf`                | Digit count of the coefficient; power of ten of the leading digit.                                                                 |
| `scientificParts`, `engineeringParts` | `{ mantissa, exponent }`; mantissa keeps every significant digit.                                                                  |
| `timesTen`, `eNotation`               | "4.50 × 10⁻³" and "4.50e-3" from those parts.                                                                                      |
| `siPrefix(v)`                         | Engineering mantissa with its SI symbol (q … Q), or undefined beyond 10^±30.                                                       |
| `toPlain(v)`                          | Plain decimal; `exact: false` when plain notation cannot show the precision.                                                       |

Limits: inputs up to `MAX_LENGTH` (200) characters, powers of ten within ±`MAX_EXPONENT` (10,000),
plain decimals up to `MAX_PLAIN_LENGTH` (1,000) characters. All arithmetic is on BigInt, so nothing
is lost to binary floating point.
