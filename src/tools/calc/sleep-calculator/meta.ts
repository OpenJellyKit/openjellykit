import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sleep-calculator',
  category: 'calc',
  title: 'Sleep Calculator',
  description:
    'Find a bedtime for the hour you must wake, or wake-up times for the hour you go to bed, in whole sleep cycles.',
  intro:
    'Tell the calculator when you have to get up and it lists bedtimes that give you three to six complete sleep cycles, allowing time to fall asleep. Or tell it when you are going to bed and it lists alarm times that fall between cycles rather than in the middle of one.\n\nThe usual figures are a 90-minute cycle and about 15 minutes to drop off, and you can change both to suit yourself. Each option shows how long you would sleep and whether it reaches the seven hours generally advised for adults.',
  keywords: [
    'bedtime',
    'wake up time',
    'sleep cycles',
    'when to sleep',
    'when to wake up',
    'alarm time',
    'rem cycle',
    '90 minute cycle',
    'how much sleep',
  ],
  related: [
    'calc/time-calculator',
    'calc/duration-calculator',
    'calc/bmi-calculator',
    'calc/calorie-calculator',
    'calc/pomodoro-timer',
  ],
  howItWorks: [
    'For a wake-up time, each bedtime is the wake-up time minus a whole number of cycles and minus the time you take to fall asleep.',
    'For a bedtime, each wake-up time is the bedtime plus the time to fall asleep plus a whole number of cycles.',
    'Three to six cycles are listed. With 90-minute cycles that is 4 hours 30 minutes to 9 hours of sleep; five cycles, 7 hours 30 minutes, is offered first.',
  ],
  faq: [
    {
      q: 'Why wake up at the end of a sleep cycle?',
      a: 'Being woken from deep sleep tends to leave people groggy for a while, and the end of a cycle is when sleep is lightest. Timing the alarm to a cycle boundary is a popular rule of thumb, not a guarantee.',
    },
    {
      q: 'Is every sleep cycle exactly 90 minutes?',
      a: 'No. Cycles commonly run from about 70 to 120 minutes and change through the night and between people. Set the cycle length to what suits you if 90 minutes does not.',
    },
    {
      q: 'How much sleep do adults need?',
      a: 'Health bodies generally advise adults to get at least 7 hours a night. The table marks which options reach that. This calculator is not medical advice.',
    },
    {
      q: 'What time formats can I type?',
      a: 'A 24-hour time such as 6:45 or 22:30, or a 12-hour time such as 6:45 am or 10:30 pm. Choose 12-hour or 24-hour for the results.',
    },
  ],
});
