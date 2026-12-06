import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'due-date-calculator',
  category: 'calc',
  title: 'Due Date Calculator',
  description:
    'Estimate a pregnancy due date from the last period, the conception date or an IVF transfer, with weeks along and milestones.',
  intro:
    'Enter the first day of your last period and your usual cycle length, or a conception date, or the date of an IVF embryo transfer. The calculator gives the estimated due date, how many weeks and days along you are today or on any date you choose, which trimester that is, and how many days remain.\n\nA table lists the dates on which each trimester begins and when the pregnancy reaches early, full, late and post term. It is an estimate from dates alone, meant to help you plan, not to replace your midwife or doctor.',
  keywords: [
    'pregnancy calculator',
    'estimated due date',
    'edd',
    'how many weeks pregnant',
    'pregnancy weeks',
    'naegele rule',
    'last menstrual period',
    'conception date',
    'ivf due date',
    'trimester dates',
  ],
  related: [
    'calc/add-subtract-days',
    'calc/date-difference-calculator',
    'calc/age-calculator',
    'calc/week-number',
    'calc/bmi-calculator',
  ],
  howItWorks: [
    'A pregnancy is dated from the first day of the last period and lasts 280 days, 40 weeks, to the due date. For a cycle longer or shorter than 28 days, the date moves by the difference.',
    'From a conception date the count starts 14 days earlier. From an IVF transfer it starts 17 days earlier for a day-3 embryo and 19 days earlier for a day-5 embryo.',
    'Weeks along are the whole weeks and extra days since that start. The second trimester is counted from 14 weeks and the third from 28 weeks; early term from 37, full term from 39, late term from 41 and post-term from 42.',
  ],
  faq: [
    {
      q: 'How accurate is a due date?',
      a: 'It is an estimate. Only a small share of babies are born on the day itself, and most arrive in the weeks around it. An early ultrasound scan usually dates a pregnancy more precisely than dates alone, so your care team may give you a different date.',
    },
    {
      q: 'Why is pregnancy counted from the last period and not from conception?',
      a: 'The first day of the last period is usually known, while the day of conception rarely is. By convention the count starts there, about two weeks before conception, so at conception you are already counted as two weeks pregnant.',
    },
    {
      q: 'My cycles are irregular. Which option should I use?',
      a: 'If you know roughly when you conceived, use the conception date. Otherwise enter your average cycle length and treat the result as rough. A scan is the reliable way to date a pregnancy with irregular cycles.',
    },
    {
      q: 'Is anything I enter stored or sent?',
      a: 'Nothing is sent anywhere. The dates are kept in the page address so that a link reproduces the result, so think about that before sharing the link.',
    },
  ],
});
