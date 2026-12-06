import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'calorie-calculator',
  category: 'calc',
  title: 'Calorie Calculator',
  description:
    'Estimate your resting metabolic rate and daily calorie needs with the Mifflin-St Jeor equation, by activity level and goal.',
  intro:
    'Enter your sex, age, height and weight, choose how active you are and whether you want to keep, lose or gain weight. The calculator estimates your resting energy use (BMR), the calories that keep your weight steady (TDEE) and a daily figure for your goal, in kilocalories and kilojoules.\n\nA table shows maintenance calories at every activity level, so you can see what a change in routine is worth. The figures are estimates for healthy adults, not medical advice.',
  keywords: [
    'tdee',
    'bmr',
    'calories per day',
    'maintenance calories',
    'calorie deficit',
    'weight loss',
    'mifflin st jeor',
    'energy expenditure',
    'kcal',
    'kilojoules',
  ],
  related: [
    'calc/bmi-calculator',
    'calc/running-pace-calculator',
    'calc/weight-converter',
    'calc/unit-converter',
  ],
  howItWorks: [
    'Resting energy uses the Mifflin-St Jeor equation: 10 × weight in kg + 6.25 × height in cm − 5 × age, plus 5 for men or minus 161 for women.',
    'Maintenance multiplies that by a standard activity factor, from 1.2 for a desk job with little exercise to 1.9 for a physical job with daily training.',
    'A weight goal adds or removes about 7,700 kcal for each kilogram a week, spread over seven days: 550 kcal a day for half a kilogram.',
  ],
  faq: [
    {
      q: 'How accurate is this?',
      a: 'For most healthy adults the equation lands within about 10% of a measured resting rate, but some people sit well outside that. Use the figure as a starting point and adjust after a few weeks of watching your weight.',
    },
    {
      q: 'Why does it warn about a low target?',
      a: 'Eating under about 1,200 kcal a day for women or 1,500 for men is commonly advised against without medical supervision. The warning appears when a goal would take you below that; a slower goal avoids it.',
    },
    {
      q: 'Can teenagers use it?',
      a: 'No. The equation was built from adults, so the calculator takes ages from 18 to 100. Growing teenagers need advice that accounts for growth.',
    },
    {
      q: 'Why does it ask for sex?',
      a: 'The equation has a different constant for men and women, reflecting average differences in body composition. Choose the one closer to your physiology; the result is an estimate either way.',
    },
  ],
});
