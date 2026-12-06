import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'quadratic-equation-solver',
  category: 'calc',
  title: 'Quadratic Equation Solver',
  description:
    'Solve ax² + bx + c = 0 for real or complex roots, with the discriminant, vertex, factored form and every step shown.',
  intro:
    'Enter the coefficients a, b and c of ax² + bx + c = 0 to get both roots, whether they are two real numbers, one repeated root or a pair of complex conjugates. The discriminant, the vertex of the parabola, its axis of symmetry, y-intercept and factored form are listed too, with the quadratic formula worked through using your numbers.\n\nCoefficients are used exactly as typed, so the tool never mistakes a zero discriminant for a tiny positive one, and rational roots are given exactly, as fractions where they do not end.',
  keywords: [
    'quadratic formula',
    'solve for x',
    'roots',
    'discriminant',
    'parabola vertex',
    'complex roots',
    'second degree polynomial',
    'factor quadratic',
    'zeros',
  ],
  related: [
    'calc/scientific-calculator',
    'calc/exponent-root-calculator',
    'calc/fraction-calculator',
    'calc/proportion-calculator',
  ],
  howItWorks: [
    'The discriminant Δ = b² − 4ac is computed exactly from the coefficients as typed. Its sign decides whether there are two real roots, one repeated root or two complex roots.',
    'When Δ is a perfect square of a fraction, the roots (−b ± √Δ) / 2a are worked out exactly. Otherwise they are computed in a rearranged form that avoids losing digits when b is much larger than the other coefficients.',
    'The vertex is at x = −b / 2a, where the parabola turns. If a is 0 the equation is linear and its single root is given instead.',
    'Inputs are kept in the page address, so an equation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'What does the discriminant tell me?',
      a: 'If Δ is positive the parabola crosses the x-axis twice, giving two real roots. If Δ is zero it touches the axis once. If Δ is negative it never reaches the axis and the roots are complex.',
    },
    {
      q: 'Why do my roots show as fractions?',
      a: 'When the roots are rational but their decimals never end, such as 1/3, the exact fraction is shown with a rounded decimal beside it, so you lose nothing.',
    },
    {
      q: 'How accurate are irrational roots?',
      a: 'They are rounded to 15 significant digits. The formula is rearranged so that subtracting two nearly equal numbers, the usual source of error, never happens.',
    },
  ],
});
