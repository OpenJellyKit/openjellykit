import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'final-grade-calculator',
  category: 'calc',
  title: 'Final Grade Calculator',
  description:
    'Find the score you need on a final exam to reach the course grade you want, from your current grade and the final’s weight.',
  intro:
    'Enter your grade in the course so far, how much the final exam counts for and the grade you are aiming for. The calculator tells you the lowest score on the final that gets you there, rounded up so that it is always enough.\n\nIt also shows the course grade you would end with if you aced the final or scored nothing, and what you would need for an A, B, C or D, so you can see at a glance which targets are within reach and which are already secured.',
  keywords: [
    'final exam',
    'what do i need on my final',
    'exam score needed',
    'grade needed',
    'weighted grade',
    'course grade',
    'final exam weight',
    'pass the class',
  ],
  related: [
    'calc/gpa-calculator',
    'calc/percentage-calculator',
    'calc/proportion-calculator',
    'calc/ratio-calculator',
    'calc/scientific-calculator',
  ],
  howItWorks: [
    'Your course grade is the current grade times the share that is not the final, plus the final score times the final’s share: grade = current × (1 − w) + final × w.',
    'Solved for the final, that gives final = (target − current × (1 − w)) ÷ w. The answer is rounded up to the next tenth of a percent.',
    'A result above 100% means the target cannot be reached without extra credit; a result of 0% or below means it is already secured.',
  ],
  faq: [
    {
      q: 'What should I enter as my current grade?',
      a: 'Your grade in the course as it stands before the final, as a percentage. Most gradebooks show it. If yours shows points, divide the points earned by the points possible so far.',
    },
    {
      q: 'Does this work if my course uses weighted categories?',
      a: 'Yes, as long as your current grade already accounts for the other categories and the final is a separate share of the total. Enter that share as the final’s weight.',
    },
    {
      q: 'Why does it say I need more than 100%?',
      a: 'Because with the final counting for that share, even a perfect score cannot lift the grade to your target. The table shows the highest grade you can reach, under “With 100% on the final”.',
    },
    {
      q: 'Which percentages count as an A, B, C or D?',
      a: 'The table uses the common cut-offs of 90, 80, 70 and 60 percent. If your course uses others, enter your own target in the form instead.',
    },
  ],
});
