import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cooking-converter',
  category: 'calc',
  title: 'Cooking Measurement Converter',
  description:
    'Convert recipe amounts between cups, spoons, millilitres, grams and ounces for 17 common ingredients, and scale a recipe by servings.',
  intro:
    'Type an amount, choose the measure it is in and the one you want. Cups, tablespoons, teaspoons, fluid ounces and millilitres convert among themselves exactly, as do grams, kilograms, ounces and pounds. To go between a volume and a weight, pick the ingredient: two cups of flour weigh far less than two cups of honey.\n\nSet how many the recipe serves and how many you are cooking for, and the amount is scaled before it is converted. Results in cups and spoons also come as the nearest fraction a measuring set can show, such as 1 ⅓ cups, and a table lists the same amount in every other measure.',
  keywords: [
    'cups to grams',
    'grams to cups',
    'tablespoons to grams',
    'baking conversion',
    'recipe converter',
    'recipe scaler',
    'kitchen',
    'flour',
    'sugar',
    'butter',
    'teaspoon',
    'ml to cups',
    'servings',
  ],
  related: [
    'calc/volume-converter',
    'calc/weight-converter',
    'calc/temperature-converter',
    'calc/unit-converter',
    'calc/fraction-calculator',
  ],
  howItWorks: [
    'Volumes are converted through millilitres using the US definitions: a cup is 236.5882365 ml, with 16 tablespoons to the cup and 3 teaspoons to the tablespoon. A metric cup is 250 ml.',
    'Weights are converted through grams: an ounce is 28.349523125 g and a pound 453.59237 g.',
    'Between volume and weight, the ingredient’s typical weight per US cup is used, for example 125 g for all-purpose flour, 200 g for granulated sugar and 227 g for butter.',
    'Scaling multiplies the amount by the servings you want divided by the servings the recipe makes, before converting.',
  ],
  faq: [
    {
      q: 'How accurate are the gram figures for flour and sugar?',
      a: 'They are typical values for a cup spooned in and levelled off. A cup scooped straight from the bag can hold 20 percent more flour, and sifted flour less. For baking that needs precision, weigh the ingredient once and use that figure.',
    },
    {
      q: 'Which cup does it use?',
      a: 'The US cup of about 236.6 ml, which most American recipes mean, and separately the metric cup of 250 ml used in Australia, New Zealand and Canada. Tablespoons and teaspoons are US measures, which differ only slightly from metric ones (15 and 5 ml).',
    },
    {
      q: 'What is the difference between ounces and fluid ounces?',
      a: 'An ounce is a weight, about 28.35 g. A fluid ounce is a volume, about 29.57 ml. They match only for liquids close to the density of water, so the ingredient matters when converting between them.',
    },
    {
      q: 'Can I enter fractions?',
      a: 'Yes. Type 3/4 or 1 1/2 as well as decimals. Amounts up to one million are accepted, and servings from just above zero to 10,000.',
    },
    {
      q: 'Is anything I enter saved?',
      a: 'No. The conversion happens in this page and nothing is sent anywhere. The values are kept in the page address so that a copied link shows the same conversion.',
    },
  ],
});
