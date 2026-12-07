import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/ics-calendar-tool', {
  modeLabel: 'Mode',
  modeInspect: 'Inspect & export',
  modeCreate: 'Create .ics event',

  sourcePane: 'ICS source',
  eventsPane: 'Events',
  exportPane: 'Export',
  builderPane: 'Event details',
  generatedPane: 'Generated .ics',

  uploadFile: 'Load .ics',
  uploadFileHint: 'Load a local .ics or .ical calendar file',
  clear: 'Clear',
  samplesLabel: 'Samples:',
  sampleSprint: 'Team sprint',
  sampleInvite: 'Meeting invite',
  sampleHolidays: 'All-day dates',

  inputLabel: 'iCalendar (.ics) source text',
  inputPlaceholder: 'Paste BEGIN:VCALENDAR… text or load a local .ics file…',
  searchLabel: 'Filter events',
  searchPlaceholder: 'Filter by title, location, or attendee…',

  statEvents: 'Events',
  statSpan: 'Date span',
  statAttendees: 'Attendees / alarms',
  statCalendar: 'Calendar',
  statNone: '—',
  statRecurring: (count: number) => (count === 0 ? 'One-time events' : `${count} recurring`),
  statSpanSingle: 'Single day',
  statSpanDays: (days: number) => `${days} ${days === 1 ? 'day' : 'days'} span`,
  statAttendeesValue: (attendees: number, alarms: number) => `${attendees} / ${alarms}`,
  statAttendeesDetail: (alarms: number) => `${alarms} ${alarms === 1 ? 'reminder' : 'reminders'}`,
  statCalendarDefault: 'iCalendar 2.0',
  statCalendarMethod: (method: string, tzCount: number) =>
    tzCount > 0 ? `${method} · ${tzCount} TZ` : method,

  exportFormatLabel: 'Export as',
  exportOutputAria: 'Exported calendar output',
  generatedOutputAria: 'Generated iCalendar output',
  exportCsv: 'CSV',
  exportJson: 'JSON',
  exportIcs: 'Clean .ics',
  copy: 'Copy',
  copyWhat: 'Copy exported calendar data',
  download: 'Download',
  downloadWhat: (ext: string) => `Download .${ext} file`,
  saveSingleEvent: 'Save .ics',
  saveSingleEventWhat: (title: string) => `Download ${title} as .ics`,
  openInInspector: 'Inspect this .ics',

  allDayBadge: 'All day',
  recurringBadge: 'Recurring',
  statusConfirmed: 'Confirmed',
  statusTentative: 'Tentative',
  statusCancelled: 'Cancelled',
  partstatAccepted: 'Accepted',
  partstatDeclined: 'Declined',
  partstatTentative: 'Tentative',
  partstatNeedsAction: 'Pending',
  partstatDelegated: 'Delegated',

  labelWhen: 'When',
  labelLocation: 'Location',
  labelRecurrence: 'Repeats',
  labelOrganizer: 'Organizer',
  labelAttendees: 'Attendees',
  labelAlarms: 'Reminders',
  labelLink: 'Link',
  labelUid: 'UID',
  untitledEvent: 'Untitled event',

  emptyTitle: 'No events to display',
  emptyText: 'Paste an .ics file, load one from your device, or pick a sample above.',
  emptyFilterTitle: 'No matching events',
  emptyFilterText: 'Try a shorter filter or clear the search box to see every event.',

  // Builder form labels
  fieldSummary: 'Event title',
  fieldSummaryPlaceholder: 'Quarterly roadmap review',
  fieldAllDay: 'All-day event',
  fieldStartDate: 'Start date',
  fieldStartTime: 'Start time',
  fieldEndDate: 'End date',
  fieldEndTime: 'End time',
  fieldTimezone: 'Timezone',
  fieldLocation: 'Location',
  fieldLocationPlaceholder: 'Room 4B or conference link',
  fieldOrganizer: 'Organizer email',
  fieldOrganizerPlaceholder: 'host@example.com',
  fieldAttendees: 'Attendee emails (comma-separated)',
  fieldAttendeesPlaceholder: 'alex@example.com, sam@example.com',
  fieldRecurrence: 'Repeat',
  fieldRepeatCount: 'Occurrences',
  fieldReminder: 'Reminder',
  fieldUrl: 'URL',
  fieldUrlPlaceholder: 'https://example.com/agenda',
  fieldDescription: 'Description',
  fieldDescriptionPlaceholder: 'Agenda items, notes, or dial-in instructions…',
  defaultDraftSummary: 'Quarterly Roadmap Review',
  defaultDraftLocation: 'Conference Room 4B',
  defaultDraftDescription: 'Review Q3 milestones, capacity targets, and release dates.',

  tzUtc: 'UTC (Z)',
  tzFloating: 'Local floating time',
  tzNewYork: 'America/New_York',
  tzChicago: 'America/Chicago',
  tzDenver: 'America/Denver',
  tzLosAngeles: 'America/Los_Angeles',
  tzLondon: 'Europe/London',
  tzBerlin: 'Europe/Berlin',
  tzTokyo: 'Asia/Tokyo',
  tzSydney: 'Australia/Sydney',

  repeatNone: 'Does not repeat',
  repeatDaily: 'Daily',
  repeatWeekly: 'Weekly',
  repeatMonthly: 'Monthly',
  repeatYearly: 'Yearly',

  reminderNone: 'No reminder',
  reminder10m: '10 minutes before',
  reminder15m: '15 minutes before',
  reminder30m: '30 minutes before',
  reminder1h: '1 hour before',
  reminder1d: '1 day before',

  // Recurrence & duration formatting
  freqDaily: 'Daily',
  freqWeekly: 'Weekly',
  freqMonthly: 'Monthly',
  freqYearly: 'Yearly',
  everyN: (n: number, unit: string) => `Every ${n} ${unit}`,
  unitDays: 'days',
  unitWeeks: 'weeks',
  unitMonths: 'months',
  unitYears: 'years',
  onDays: (days: string) => `on ${days}`,
  forCount: (count: number) => `${count} ${count === 1 ? 'time' : 'times'}`,
  untilDate: (date: string) => `until ${date}`,
  dayMon: 'Mon',
  dayTue: 'Tue',
  dayWed: 'Wed',
  dayThu: 'Thu',
  dayFri: 'Fri',
  daySat: 'Sat',
  daySun: 'Sun',
  durationDays: (d: number) => `${d}d`,
  durationHours: (h: number) => `${h}h`,
  durationMinutes: (m: number) => `${m}m`,
  triggerBefore: (dur: string) => `${dur} before`,
  triggerAfter: (dur: string) => `${dur} after`,
  triggerAtStart: 'At event start',

  // Errors & notices
  errorEmpty: 'Paste or load an .ics file to inspect its events.',
  errorNotIcs:
    'No VCALENDAR or VEVENT block found. Make sure the file starts with BEGIN:VCALENDAR.',
  errorNoEvents: 'Valid VCALENDAR header, but it contains zero VEVENT entries.',
  errorFileRead: 'Could not read that file as UTF-8 text.',
  errorFileTooLarge: (maxMb: number) =>
    `That file exceeds the ${maxMb} MB limit. Try a smaller calendar export.`,
  errorBuilderTitle: 'Enter an event title to generate a valid .ics file.',
  errorBuilderDates: 'End date and time must be on or after the start date and time.',
  privacyNotice:
    'Calendar parsing, event creation, and CSV/JSON/ICS exports run 100% locally in your browser with zero uploads.',

  // Samples
  sampleSprintText: `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Calendar Sample//Sprint//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
X-WR-CALNAME:Product Sprint 14
BEGIN:VEVENT
UID:sprint14-kickoff@example.com
DTSTAMP:20260701T080000Z
DTSTART;TZID=America/New_York:20260706T093000
DTEND;TZID=America/New_York:20260706T103000
SUMMARY:Sprint 14 Kickoff & Scope Lock
LOCATION:Studio A / Main Bridge
DESCRIPTION:Review release priorities\\, confirm test budgets\\, and assign owners.\\nAgenda posted in team docs.
STATUS:CONFIRMED
ORGANIZER;CN=Maya Chen:mailto:maya@example.com
ATTENDEE;CN=Liam Ortiz;PARTSTAT=ACCEPTED:mailto:liam@example.com
ATTENDEE;CN=Nadia Patel;PARTSTAT=TENTATIVE:mailto:nadia@example.com
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT15M
DESCRIPTION:Kickoff starts in 15 minutes
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:sprint14-standup@example.com
DTSTAMP:20260701T080000Z
DTSTART;TZID=America/New_York:20260707T091500
DTEND;TZID=America/New_York:20260707T093000
RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6
SUMMARY:Engineering Check-in
LOCATION:Huddle Room 2
DESCRIPTION:Quick blockers and release readiness sync.
STATUS:CONFIRMED
END:VEVENT
BEGIN:VEVENT
UID:sprint14-demo@example.com
DTSTAMP:20260701T080000Z
DTSTART;TZID=America/New_York:20260717T150000
DTEND;TZID=America/New_York:20260717T160000
SUMMARY:Sprint 14 Demo & Retro
LOCATION:Town Hall Auditorium
URL:https://example.com/sprint-14-notes
STATUS:TENTATIVE
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
DESCRIPTION:Prepare demo slides
END:VALARM
END:VEVENT
END:VCALENDAR`,

  sampleInviteText: `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Calendar Sample//Invite//EN
METHOD:REQUEST
X-WR-CALNAME:Architecture Review Invite
BEGIN:VEVENT
UID:arch-review-20260812@example.com
DTSTAMP:20260801T140000Z
DTSTART:20260812T160000Z
DTEND:20260812T173000Z
SUMMARY:Offline Storage & Sync Architecture Review
LOCATION:Conference Room North
DESCRIPTION:Walkthrough of local-first indexing\\, cache budgets\\, and failover testing.
STATUS:CONFIRMED
ORGANIZER;CN=Jordan Ellis:mailto:jordan@example.com
ATTENDEE;CN=Priya Nair;PARTSTAT=ACCEPTED:mailto:priya@example.com
ATTENDEE;CN=Devon Brooks;PARTSTAT=NEEDS-ACTION:mailto:devon@example.com
ATTENDEE;CN=Elena Morales;PARTSTAT=DECLINED:mailto:elena@example.com
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT15M
DESCRIPTION:Reminder
END:VALARM
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P1D
DESCRIPTION:Review pre-read document
END:VALARM
END:VEVENT
END:VCALENDAR`,

  sampleHolidaysText: `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Calendar Sample//All-Day//EN
X-WR-CALNAME:Company Offsite & Milestones
BEGIN:VEVENT
UID:offsite-2026@example.com
DTSTAMP:20260501T120000Z
DTSTART;VALUE=DATE:20260914
DTEND;VALUE=DATE:20260917
SUMMARY:Annual Design & Engineering Offsite
LOCATION:Portland Waterfront Center
DESCRIPTION:Three-day team planning retreat and workshops.
STATUS:CONFIRMED
END:VEVENT
BEGIN:VEVENT
UID:release-freeze-2026@example.com
DTSTAMP:20260501T120000Z
DTSTART;VALUE=DATE:20261001
DTEND;VALUE=DATE:20261002
SUMMARY:Q4 Release Freeze
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR`,
});
