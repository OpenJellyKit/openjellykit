import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'body-fat-calculator',
  category: 'calc',
  title: 'Body Fat Calculator',
  description:
    'Estimate body-fat percentage from height and neck, waist and hip measurements with the US Navy tape method.',
  intro:
    'All you need is a tape measure. Enter your height and the distance around your neck and waist, and for women your hips, in centimetres or inches. The calculator applies the US Navy circumference equations and gives an estimated body-fat percentage and the category it falls in.\n\nAdd your weight to see how much of it is fat and how much is lean mass. The estimate is useful for tracking change over time with the same tape and technique; it is less precise than a laboratory scan, and the limits are explained below the result.',
  keywords: [
    'body fat percentage',
    'navy method',
    'tape measure',
    'lean body mass',
    'fat mass',
    'body composition',
    'waist measurement',
    'us navy formula',
  ],
  related: [
    'calc/bmi-calculator',
    'calc/calorie-calculator',
    'calc/running-pace-calculator',
    'calc/length-converter',
    'calc/weight-converter',
  ],
  howItWorks: [
    'Men: 86.010 × log10(waist − neck) − 70.041 × log10(height) + 36.76. Women: 163.205 × log10(waist + hip − neck) − 97.684 × log10(height) − 78.387. Every length is in inches; centimetres are divided by 2.54 first.',
    'The result is shown to one decimal place and placed in the American Council on Exercise categories for your sex.',
    'Fat mass is your weight times the percentage; lean mass is the rest.',
  ],
  faq: [
    {
      q: 'How accurate is the tape method?',
      a: 'It is an estimate. Against laboratory methods it is commonly a few percentage points out, and it tends to be less reliable for very lean, very muscular or older people. Measuring the same way each time makes it good for following a trend.',
    },
    {
      q: 'How should I measure?',
      a: 'Use a flexible tape snug against the skin without pressing in. Measure the neck just below the larynx, the waist at the navel for men and at the narrowest point for women, and the hips at their widest. Take each measurement twice and use the average.',
    },
    {
      q: 'Why does the formula need hips for women but not for men?',
      a: 'The equations were fitted separately for men and women, and for women adding the hip measurement predicted body fat better. The hip field only appears when Female is selected.',
    },
    {
      q: 'What measurements can I enter?',
      a: 'Heights from 120 to 230 cm, necks from 20 to 70 cm, waists from 40 to 200 cm and hips from 50 to 200 cm, or the same in inches. A result outside 2 to 70 percent is refused, because it means a measurement is probably wrong.',
    },
    {
      q: 'Is what I enter stored?',
      a: 'Nothing is sent anywhere. The values are kept in the page address so that a link reproduces the result, so be aware of that before sharing the link.',
    },
  ],
});
