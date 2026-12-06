import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bmi-calculator',
  category: 'calc',
  title: 'BMI Calculator',
  description:
    'Work out body mass index from height and weight in metric or imperial units, with the healthy weight range for your height.',
  intro:
    'Enter your height and weight in centimetres and kilograms, or in feet, inches and pounds. The calculator shows your body mass index to one decimal place, the adult category it falls in, and the range of weights that counts as healthy for your height.\n\nA table lists every adult category with the weights each one means at your height. BMI is a rough screening figure, not a verdict on your health; the limits are explained below the result.',
  keywords: [
    'body mass index',
    'healthy weight',
    'ideal weight',
    'overweight',
    'obesity',
    'underweight',
    'weight for height',
    'bmi chart',
    'bmi prime',
  ],
  related: [
    'calc/calorie-calculator',
    'calc/running-pace-calculator',
    'calc/unit-converter',
    'calc/weight-converter',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'BMI is weight in kilograms divided by the square of height in metres. Imperial values are converted with the exact definitions: 1 lb is 0.45359237 kg and 1 in is 2.54 cm.',
    'The figure is rounded to one decimal place and placed in the World Health Organization adult categories, which are published to one decimal.',
    'The healthy range is the weight that gives a BMI from 18.5 to 24.9 at your height.',
  ],
  faq: [
    {
      q: 'Is BMI accurate for everyone?',
      a: 'No. It cannot tell muscle from fat, so muscular people can read as overweight, and it says nothing about where fat is carried. It is not meant for children or during pregnancy, and some health bodies use lower thresholds for people of Asian descent. Treat it as a starting point for a conversation with a professional.',
    },
    {
      q: 'Can I use this for a child?',
      a: 'Not reliably. Children’s BMI is judged against growth charts for their age and sex, which this calculator does not use. It applies the adult categories only.',
    },
    {
      q: 'What heights and weights can I enter?',
      a: 'Heights from 50 to 250 cm and weights from 2 to 500 kg, or the same in feet, inches and pounds. Values outside that are refused with a message.',
    },
    {
      q: 'Is what I enter stored?',
      a: 'Nothing is sent anywhere. The values are kept in the page address so that a link reproduces the result, so be aware of that before sharing the link.',
    },
  ],
});
