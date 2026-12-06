import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/world-clock', {
  zones: 'Cities',
  addTitle: 'Add a city',
  zone: 'Time zone',
  add: 'Add',
  reset: 'Reset to the starting cities',
  clocksTitle: 'Clocks',
  yourTime: 'Your time',
  remove: (city: string) => `Remove ${city}`,
  empty: 'No cities yet',
  emptyHint: 'Choose a time zone above and press Add.',
  full: (max: number) => `You can show up to ${max} cities. Remove one to add another.`,
  already: (city: string) => `${city} is already on the board.`,
  day: 'Daytime',
  night: 'Night',
  dayHint: 'Daytime here means 06:00 to 18:00 local time, not actual sunrise and sunset.',
  today: 'Today',
  tomorrow: 'Tomorrow',
  yesterday: 'Yesterday',
  ahead: (difference: string) => `${difference} from you`,
  same: 'Same time as you',
  date: (weekday: string, date: string) => `${weekday} ${date}`,
  weekdays: 'Sun Mon Tue Wed Thu Fri Sat',
  nameWithLong: (short: string, long: string) => `${short} (${long})`,
  noDaylightSaving: 'No daylight saving time.',
  daylightUntil: (date: string, time: string, amount: string) =>
    `Daylight saving time until ${date} at ${time}, when clocks go back ${amount}.`,
  standardUntil: (date: string, time: string, amount: string) =>
    `Standard time until ${date} at ${time}, when clocks go forward ${amount}.`,
  offsetChange: (offset: string, date: string, time: string) =>
    `No daylight saving time. Clocks change to ${offset} on ${date} at ${time}.`,
  hours: (hours: number) => `${hours} h`,
  minutes: (minutes: number) => `${minutes} min`,
  hoursMinutes: (hours: number, minutes: number) => `${hours} h ${minutes} min`,
  clockLabel: (city: string, time: string, relation: string, period: string) =>
    `${city}: ${time}, ${relation}, ${period}`,
});
