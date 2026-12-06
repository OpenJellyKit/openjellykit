import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'scientific-calculator-pro',
  category: 'calc',
  title: 'Advanced Scientific Calculator',
  description:
    'Type whole formulas with combinations, permutations, hyperbolic functions and four memory registers, and see the result as you type.',
  intro:
    'This calculator takes a whole expression at once, such as 2 × sin(30) + nCr(10, 3), and shows the result as you type. It follows the usual order of operations, reads 2π or 3(4 + 1) as multiplication, and works in degrees or radians.\n\nBeyond the basics it has combinations and permutations (computed exactly with whole-number arithmetic), factorials, hyperbolic functions and their inverses, roots of any degree, logarithms in any base and a remainder operator. Four memory registers, A, B, C and M, can hold results and be used by name, and M+ and M− keep a running total. The expression and memories are kept in the page address, so a copied link reopens the same calculation.',
  keywords: [
    'ncr',
    'npr',
    'combinations',
    'permutations',
    'sinh',
    'cosh',
    'tanh',
    'memory',
    'expression',
    'formula',
    'factorial',
    'trigonometry',
  ],
  related: [
    'calc/scientific-calculator',
    'calc/factorial-calculator',
    'calc/logarithm-calculator',
    'calc/exponent-root-calculator',
    'calc/modulo-calculator',
    'calc/fraction-calculator',
  ],
  howItWorks: [
    'The expression is read by a parser written for this calculator, never run as code. Only the listed functions, constants (pi, e, tau, phi) and memories can be used.',
    'Precedence runs from + and − (loosest), through ×, ÷, mod and implied multiplication, to unary minus and √, then ^ (right to left) and ! (tightest). So −2^2 is −4 and 2^3^2 is 512.',
    'nCr and nPr are computed with exact whole-number arithmetic before being shown. Other results use double-precision floating point and are shown to 12 significant digits.',
    'In degrees, whole multiples of 90° give exact sines, cosines and tangents; tan(90°) is reported as undefined rather than as a huge number. The same holds for multiples of π/2 in radians.',
  ],
  faq: [
    {
      q: 'Which functions can I use?',
      a: 'sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, asinh, acosh, atanh, sqrt (or √), cbrt, root(x, n), ln, log(x) for base 10, log(x, b), log2, exp, abs, floor, ceil, round, nCr(n, k), nPr(n, k), x! and x mod y. Names are not case-sensitive.',
    },
    {
      q: 'How do the memory registers work?',
      a: 'Store in A, B or C saves the current result; M+ and M− add it to or take it from M; MC clears M. Type A, B, C or M in an expression to use the value. You can also type a value straight into a memory field.',
    },
    {
      q: 'Why is there no % key?',
      a: 'A percent sign means different things on different calculators, so it is refused rather than guessed. Write 15% as 15/100, and use mod for remainders. The remainder takes the sign of the divisor, so −7 mod 3 is 2.',
    },
    {
      q: 'How precise are the results?',
      a: 'Results are shown to 12 significant digits, which hides floating-point noise (0.1 + 0.2 shows 0.3). Whole numbers below 10^15 are shown in full. Factorials go up to 170!, the largest that fits in a double.',
    },
    {
      q: 'Is there a limit on expression length?',
      a: 'Yes: 500 characters and 200 levels of nesting, which keeps every calculation instant. Nothing is sent anywhere; the calculation runs in your browser.',
    },
  ],
  limits: { maxTextBytes: 2048 },
});
