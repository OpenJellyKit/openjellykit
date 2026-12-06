import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'probability-calculator',
  category: 'calc',
  title: 'Probability Calculator',
  description:
    'Combine two events into and, or, not and conditional probabilities, or find binomial odds of k successes in n independent trials.',
  intro:
    'Two calculators in one. For two events, enter P(A) and P(B) and say whether they are independent, mutually exclusive or dependent; you get the probability of both, either, exactly one or neither, the complements and both conditional probabilities. Impossible combinations are caught and explained.\n\nFor repeated trials, enter the number of trials, the chance of success on each and a number of successes k. You get the probability of exactly k, of at most, fewer than, at least and more than k, with the mean and spread of the binomial distribution, for up to 100,000 trials.',
  keywords: [
    'odds',
    'chance',
    'independent events',
    'mutually exclusive',
    'conditional probability',
    'binomial distribution',
    'union intersection',
    'complement',
    'at least one',
    'coin flip',
    'success failure',
  ],
  related: [
    'calc/permutation-combination',
    'calc/dice-roller',
    'calc/percentage-calculator',
    'calc/random-number-generator',
  ],
  howItWorks: [
    'Event probabilities are combined exactly from the decimals you type, using P(A and B) from the relation you choose and P(A or B) = P(A) + P(B) − P(A and B).',
    'For dependent events, P(A and B) = P(A) × P(B | A) must lie between P(A) + P(B) − 1 and the smaller of P(A) and P(B); outside that range no pair of events exists, and the tool says so.',
    'Binomial probabilities are built term by term from the most likely count outward, in logarithms, and normalised to sum to 1. Each tail is summed directly, so very small tail probabilities stay accurate.',
    'Inputs are kept in the page address, so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'What is the difference between independent and mutually exclusive?',
      a: 'Independent events do not affect each other, like two coin flips, so P(A and B) = P(A) × P(B). Mutually exclusive events cannot both happen, like rolling a 1 and a 6 on one die, so P(A and B) = 0.',
    },
    {
      q: 'How do I find the chance of something happening at least once?',
      a: 'Use repeated trials with k = 1 and read P(X ≥ 1). For example, a 1 in 6 chance tried 4 times gives about 51.8%.',
    },
    {
      q: 'Can I enter percentages?',
      a: 'Enter probabilities as decimals from 0 to 1: 35% is 0.35. Results are shown both as decimals and as percentages.',
    },
    {
      q: 'How accurate are the binomial results?',
      a: 'To about 10 significant digits, for up to 100,000 trials. Probabilities too small for ordinary decimals, such as 10⁻⁴⁰⁰, are still given as powers of ten rather than rounded to 0.',
    },
  ],
});
