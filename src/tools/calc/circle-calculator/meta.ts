import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'circle-calculator',
  category: 'calc',
  title: 'Circle Area and Circumference Calculator',
  description:
    'Work out a circle’s radius, diameter, circumference and area from any one of them, with each formula shown using your own numbers.',
  intro:
    'Know one measure of a circle and this calculator finds the other three. Choose what you have, whether radius, diameter, circumference or area, type it in, and read off the rest in the unit you picked, rounded to the decimal places you set.\n\nEach answer comes with the formula behind it and your number put in, such as C = πd = π × 10 = 31.416, so you can follow the working, write it into homework or check a figure by hand. A tape measure wrapped round a pipe, a tree trunk or a wheel gives the circumference: start from that to get the diameter.',
  keywords: [
    'radius',
    'diameter',
    'area of a circle',
    'circumference to diameter',
    'diameter to circumference',
    'radius from area',
    'circle formula',
    'pi r squared',
    'perimeter of a circle',
    'circle measurements',
  ],
  related: [
    'calc/triangle-calculator',
    'calc/area-converter',
    'calc/length-converter',
    'calc/scientific-calculator',
  ],
  howItWorks: [
    'From the one measure you give, the other three follow by fixed rules: the diameter is twice the radius, the circumference is π times the diameter, and the area is π times the radius squared.',
    'Each figure is worked out straight from the number you typed, not from a rounded radius, so rounding in one answer never carries into the next.',
    'The formulas are shown with your number as you typed it and the result rounded to your chosen decimal places.',
  ],
  faq: [
    {
      q: 'How do I find the radius from the circumference?',
      a: 'Divide the circumference by 2π, which is about 6.2832. Choose Circumference as the known measure and the page does it for you, showing r = C ÷ 2π with your number put in.',
    },
    {
      q: 'What is the formula for the area of a circle?',
      a: 'A = πr²: pi times the radius squared. From a diameter it is πd² ÷ 4, and from a circumference C² ÷ 4π. The page shows the form that fits the measure you start from.',
    },
    {
      q: 'Which value of pi is used?',
      a: 'The full value your browser stores, about 3.141592653589793, not 3.14 or 22/7. Results are rounded only for display, to between 0 and 10 decimal places as you choose.',
    },
    {
      q: 'Can I work in inches, feet or metres?',
      a: 'Yes. Pick a unit and every length carries it, with the area in square units. The unit labels the results; it does not convert one unit into another, so enter the measure in the unit you want back.',
    },
    {
      q: 'Is there a limit on the size?',
      a: 'The measure must be greater than zero and under one billion in whatever unit you use. Anything else is refused with a message saying why.',
    },
  ],
  preset: { of: 'calc/shape-area-volume', values: { shape: 'circle' } },
});
