# ad-metrics

The arithmetic behind the advertising calculators in `business/`.

- `solveRatio(unknown, known, scale)`: for `rate = numerator / denominator × scale`, given any two
  of the three, returns all three. CTR and conversion rate use scale 100, CPC 1, CPM 1000.
- `breakEvenRoas(margin)`: the ROAS at which profit on sales covers ad spend, `1 / margin`.
- `MAX_FIGURE`: the largest figure accepted in or out (10^15).

Throws `ToolError` for a figure that is not a number, too large, or a division by zero. Whether a
figure must be positive or whole is the calling tool's rule, worded in its own strings.
