import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'meeting-cost-calculator',
  category: 'business',
  title: 'Meeting Cost Calculator',
  description:
    'See what a meeting costs from the number of people and their average pay, with a live meter that counts up as it runs.',
  intro:
    'Enter how many people are in the room and what they earn on average, as an annual salary or an hourly rate. The calculator shows what the meeting costs per hour, per minute and for its planned length, and what a recurring meeting adds up to over a year.\n\nStart the live meter when the meeting begins to watch the cost climb second by second. Add an overhead percentage to include benefits, payroll taxes and office costs, which usually make a person cost noticeably more than their pay.',
  keywords: [
    'meeting cost',
    'meeting timer',
    'meeting ticker',
    'cost of meetings',
    'salary per hour',
    'person hours',
    'productivity',
    'standup cost',
    'live cost',
  ],
  related: [
    'business/salary-converter',
    'business/freelance-rate-calculator',
    'calc/stopwatch',
    'business/time-tracker',
    'business/roi-calculator',
  ],
  howItWorks: [
    'An annual salary is divided by the paid hours in a year (2,080 for a 40-hour week) to give an hourly cost. An hourly rate is used as it is.',
    'The overhead percentage is added on top, then the hourly cost is multiplied by the number of attendees to give the cost of the room per hour.',
    'The live meter multiplies that rate by the time elapsed since you pressed Start, leaving out any time it was paused. It keeps time from the clock, so it stays right if the tab is in the background.',
    'A repeating meeting is counted as 250 working days, 52 weeks, 26 fortnights or 12 months a year.',
  ],
  faq: [
    {
      q: 'What overhead should I use?',
      a: 'A common rule of thumb is that employing someone costs 20% to 40% more than their salary once benefits, payroll taxes, equipment and space are counted. Leave it at 0 to count pay alone.',
    },
    {
      q: 'What if attendees earn very different amounts?',
      a: 'Use the average across everyone in the room: add up their salaries and divide by the number of people. The total cost is the same as counting each person separately.',
    },
    {
      q: 'What happens if I change the numbers while the meter runs?',
      a: 'The meter keeps its time and prices the whole of it at the new rate. To count someone who joined late exactly, pause, note the cost so far and start again with the new number of people.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. Everything is calculated in this tab. The inputs are kept in the page address so you can bookmark the setup for a regular meeting.',
    },
  ],
});
