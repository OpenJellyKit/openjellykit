# check-digits

Check-digit arithmetic for validators: bank account numbers, tax and VAT numbers, card-style
numbers. Import it as `@/engines/check-digits`. Pure, synchronous, no dependencies, no strings.

| Export                       | Does                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `mod97(text)`                | ISO 7064 MOD 97-10 remainder of digits and capital letters (A = 10 … Z = 35); -1 for other input. |
| `mod97CheckDigits(text)`     | The two check digits MOD 97-10 appends (98 − remainder of `text` + `00`). IBAN check digits.      |
| `alphanumericValue(char)`    | 0–9, A = 10 … Z = 35, else -1.                                                                    |
| `mod11_10CheckDigit(body)`   | ISO 7064 MOD 11,10 check digit (German VAT, Croatian OIB); -1 for non-digits.                     |
| `mod11_10Valid(text)`        | Whether the last digit is the MOD 11,10 check digit of the rest.                                  |
| `luhnValid(text)`            | The Luhn algorithm over all digits, check digit last.                                             |
| `weightedSum(text, weights)` | Σ digit × weight by position; -1 when not digits or shorter than the weights.                     |

Callers normalise first (remove spaces, upper-case): nothing here trims or guesses. `mod97` works
digit by digit, so a number of any length is exact.

Used by `business/iban-validator` and `business/vat-number-validator`.
