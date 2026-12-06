import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/time-zone-converter', {
  formTitle: 'Moment',
  resultTitle: 'Converted',
  date: 'Date',
  datePlaceholder: 'YYYY-MM-DD',
  time: 'Time',
  timePlaceholder: 'HH:MM',
  timeHelp: '24-hour clock, as read in the “from” zone.',
  from: 'From time zone',
  to1: 'To time zone',
  to2: 'Second time zone',
  to3: 'Third time zone',
  none: 'None',
  workStart: 'Working day starts',
  workEnd: 'Working day ends',
  workHelp: 'Local hour, Monday to Friday, used by the meeting planner.',
  now: 'Now',
  myZone: 'Use my time zone',
  summary: (time: string, city: string, others: string) => `${time} in ${city} is ${others}.`,
  inCity: (time: string, city: string) => `${time} in ${city}`,
  joinList: (items: string[]) =>
    items.length <= 1
      ? (items[0] ?? '')
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`,
  gap: (asked: string, shown: string, city: string) =>
    `${asked} does not exist in ${city} that day: the clocks skip it. The nearest real time, ${shown}, is shown.`,
  ambiguous: (asked: string, city: string) =>
    `${asked} happens twice in ${city} that day because the clocks go back. The first occurrence is shown; the second is an hour later.`,
  zoneHint: (offset: string, difference: string, dst: string) =>
    dst ? `${offset} · ${difference} · ${dst}` : `${offset} · ${difference}`,
  fromZoneHint: (offset: string, dst: string) => (dst ? `${offset} · ${dst}` : offset),
  daylightSaving: 'daylight saving time',
  sameAsFrom: 'same as source',
  aheadOf: (difference: string) => `${difference} vs source`,
  dateTime: (weekday: string, date: string, time: string) => `${weekday} ${date}, ${time}`,
  weekdays: 'Sun Mon Tue Wed Thu Fri Sat',
  plannerTitle: 'Meeting planner: each hour of the day in the source zone',
  overlap: 'Working',
  allWorking: 'Everyone',
  someWorking: (count: number, total: number) => `${count} of ${total}`,
  nobodyWorking: 'Nobody',
  nextDay: (time: string) => `${time} (+1 day)`,
  previousDay: (time: string) => `${time} (−1 day)`,
  workRange: 'The working day must end after it starts.',
  plannerNote: (start: string, end: string) =>
    `“Working” counts zones where the hour falls between ${start} and ${end} local time on a weekday.`,
});
