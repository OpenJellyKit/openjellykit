import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'time-card-calculator',
  category: 'calc',
  title: 'Time Card Calculator',
  description:
    'Add up a week of clock-in and clock-out times, minus unpaid breaks, with weekly or daily overtime and gross pay.',
  intro:
    'Type one shift per line: the day, the time you clocked in, the time you clocked out and any unpaid break. The calculator totals the hours in hours and minutes and in decimal hours, the figure most payroll forms ask for.\n\nChoose overtime after a number of hours a week or a day, add an hourly rate and an overtime multiplier, and it splits the total into regular and overtime hours and works out gross pay before tax. Shifts that run past midnight and split shifts on the same day are handled.',
  keywords: [
    'timesheet',
    'hours worked',
    'punch clock',
    'clock in clock out',
    'overtime hours',
    'weekly hours',
    'decimal hours',
    'payroll hours',
    'work hours',
    'shift hours',
  ],
  related: [
    'business/timesheet-to-invoice',
    'calc/time-calculator',
    'calc/duration-calculator',
    'calc/working-days-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Each line is read as a time in, a time out and an optional break. Times may be written as 17:30 or 5:30 pm; a break is minutes unless written as 1h or 0:45.',
    'When the time out is earlier than the time in, the shift is taken to end the next day. With rounding on, each clock time is moved to the nearest 5, 6 or 15 minutes before the shift is measured.',
    'Weekly overtime is every hour above the weekly threshold. Daily overtime adds up the hours above the daily threshold on each day, grouping lines that start with the same day name.',
    'Gross pay is regular hours times the rate plus overtime hours times the rate times the multiplier. No tax or deduction is taken off.',
  ],
  faq: [
    {
      q: 'How do I convert hours and minutes to decimal hours?',
      a: 'Divide the minutes by 60 and add them to the hours: 38 hours 45 minutes is 38.75 hours. The calculator shows both forms for every total.',
    },
    {
      q: 'Which overtime rule should I choose?',
      a: 'It depends on where you work and your contract. Many places count overtime after 40 hours a week; some count it after 8 hours in a day. Check the rule that applies to you; this tool applies whichever one you pick, not both at once.',
    },
    {
      q: 'Can I enter more than one shift on the same day?',
      a: 'Yes. Put each shift on its own line and start both with the same day name. For daily overtime they are added together before the threshold is applied.',
    },
    {
      q: 'How many shifts can I enter?',
      a: 'Up to 200 lines, enough for several weeks. Blank lines and lines starting with # are skipped, so you can leave notes.',
    },
    {
      q: 'Is my timesheet stored?',
      a: 'Nothing is sent anywhere. The form is kept in the page address so that a link reproduces the result, so keep that in mind before sharing the link.',
    },
  ],
});
