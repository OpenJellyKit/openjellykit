import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gpa-calculator',
  category: 'calc',
  title: 'GPA Calculator',
  description:
    'Work out a grade point average from letter grades or percentages and credits, weighted or unweighted, term or cumulative.',
  intro:
    'List your courses one per line with the grade and the credits, for example “Biology, B+, 4”. The calculator turns each grade into grade points, weights them by credits and gives your GPA to two decimal places, with the quality points behind it.\n\nChoose the 4.0 scale or the 4.3 scale on which an A+ counts extra, or enter percentages and have them converted. Turn on weighting to add half a point for honors courses and a whole point for AP and IB courses, and enter your GPA and credits so far to see the cumulative figure.',
  keywords: [
    'grade point average',
    'cumulative gpa',
    'weighted gpa',
    'unweighted gpa',
    'college gpa',
    'high school gpa',
    'semester gpa',
    'letter grades',
    'quality points',
    'credit hours',
  ],
  related: [
    'calc/final-grade-calculator',
    'calc/percentage-calculator',
    'calc/ratio-calculator',
    'calc/fraction-calculator',
    'calc/scientific-calculator',
  ],
  howItWorks: [
    'Each letter grade becomes grade points: A is 4.0, A− 3.7, B+ 3.3, B 3.0 and so on down to D− 0.7 and F 0. A+ is 4.0 on the 4.0 scale and 4.3 on the 4.3 scale. A number is taken as grade points, or on the percentage scale as a percentage.',
    'Each course’s points are multiplied by its credits to give quality points. The GPA is the total quality points divided by the total graded credits.',
    'With weighting on, a course whose name contains Honors or H adds 0.5 point and one whose name contains AP or IB adds 1.0. An F earns no extra point.',
    'Pass/fail, credit-only, withdrawn and incomplete courses, and courses with 0 credits, are listed but left out of the average.',
  ],
  faq: [
    {
      q: 'What is the difference between weighted and unweighted GPA?',
      a: 'An unweighted GPA treats every course the same, so it tops out at 4.0. A weighted GPA adds extra points for harder courses such as honors, AP or IB, so it can go above 4.0. Many high schools report both; colleges often recalculate their own.',
    },
    {
      q: 'How do I calculate a cumulative GPA?',
      a: 'Enter this term’s courses, then your GPA so far and the number of credits it covers. The calculator combines the quality points of both and divides by all the credits together.',
    },
    {
      q: 'My school uses a different scale. Will this work?',
      a: 'It uses the common US letter values, and a common band for percentages. If your school assigns different points, type the grade points as numbers instead of letters and they are used exactly as written.',
    },
    {
      q: 'How many courses can I enter?',
      a: 'Up to 200, with up to 30 credits each. Blank lines and lines starting with # are skipped, so you can label terms.',
    },
  ],
});
