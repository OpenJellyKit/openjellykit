import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/event-countdown', {
  formTitle: 'Event',
  resultTitle: 'Countdown',
  name: 'Event name',
  namePlaceholder: 'Launch day, holiday, deadline…',
  defaultName: 'New Year',
  date: 'Date',
  datePlaceholder: 'YYYY-MM-DD',
  time: 'Time',
  timePlaceholder: 'HH:MM',
  timeHelp: '24-hour clock.',
  zone: 'Time zone',
  zoneHelp:
    'Each viewer’s own time counts down to the same clock time wherever they are, like New Year. A named zone fixes one moment for everyone.',
  viewerLocal: 'Each viewer’s own time',
  until: (name: string) => `Until ${name}`,
  since: (name: string) => `Since ${name}`,
  untilUnnamed: 'Until the event',
  sinceUnnamed: 'Since the event',
  days: 'days',
  hours: 'hours',
  minutes: 'minutes',
  seconds: 'seconds',
  arrived: (name: string) => `${name} is here.`,
  arrivedUnnamed: 'The moment has arrived.',
  target: 'Target',
  inYourTime: 'In your time',
  dateTime: (weekday: string, date: string, time: string, zone: string) =>
    `${weekday} ${date}, ${time} (${zone})`,
  weekdays: 'Sun Mon Tue Wed Thu Fri Sat',
  calendarDays: (count: number) => `Calendar days apart: ${formatNumber(count, 0)}`,
  gap: (asked: string, shown: string) =>
    `${asked} is skipped by a clock change that day, so the countdown uses ${shown}.`,
  ambiguous: (asked: string) =>
    `${asked} happens twice that day because the clocks go back; the countdown uses the first.`,
  shareNote:
    'The event is kept in the page address. Copy the link to share this countdown; nothing is uploaded.',
  timerLabel: (name: string) => `Countdown to ${name}`,
  timerLabelUnnamed: 'Countdown',
});
