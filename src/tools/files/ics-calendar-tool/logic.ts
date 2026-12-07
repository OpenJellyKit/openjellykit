import { code } from '@/lib/strings';
import { s } from './strings';
import type { ExportFormat, ReminderChoice, RepeatChoice, TimezoneChoice } from './options';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type IcsDateValue = {
  raw: string;
  allDay: boolean;
  utc: boolean;
  tzid?: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** Epoch ms in UTC (or local-like UTC reference for floating dates) for sorting & duration math. */
  sortMs: number;
};

export type IcsPerson = {
  name?: string;
  email: string;
  partstat?: string;
  role?: string;
};

export type IcsAlarm = {
  action: string;
  trigger: string;
  triggerLabel: string;
  description?: string;
};

export type IcsEvent = {
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
  status?: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED' | string;
  start?: IcsDateValue;
  end?: IcsDateValue;
  durationRaw?: string;
  durationLabel?: string;
  rrule?: string;
  rruleSummary?: string;
  organizer?: IcsPerson;
  attendees: IcsPerson[];
  alarms: IcsAlarm[];
  categories: string[];
  rawLines: string[];
};

export type ParsedCalendar = {
  name?: string;
  prodId?: string;
  version?: string;
  method?: string;
  timezoneCount: number;
  events: IcsEvent[];
  stats: {
    eventCount: number;
    recurringCount: number;
    attendeeCount: number;
    alarmCount: number;
    earliestLabel: string;
    latestLabel: string;
    spanDays: number;
  };
};

export type ParseResult = { ok: true; calendar: ParsedCalendar } | { ok: false; error: string };

export type BuilderDraft = {
  summary: string;
  allDay: boolean;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:MM
  timezone: TimezoneChoice;
  location: string;
  organizer: string;
  attendees: string;
  repeat: RepeatChoice;
  repeatCount: number;
  reminder: ReminderChoice;
  url: string;
  description: string;
};

type ContentLine = {
  name: string;
  params: Record<string, string>;
  value: string;
  raw: string;
};

/** Unfold RFC 5545 folded lines (CRLF or LF followed by single space or horizontal tab). */
export function unfoldIcsLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalized.replace(/\n[ \t]/g, '');
  return unfolded.split('\n').filter((line) => line.trim().length > 0);
}

/** Parse one unfolded RFC 5545 content line into name, params, and raw value. */
export function parseContentLine(line: string): ContentLine | null {
  let inQuotes = false;
  let colonIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx <= 0) return null;

  const head = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);

  const segments: string[] = [];
  let start = 0;
  inQuotes = false;
  for (let i = 0; i < head.length; i++) {
    const ch = head[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ';' && !inQuotes) {
      segments.push(head.slice(start, i));
      start = i + 1;
    }
  }
  segments.push(head.slice(start));

  const name = (segments[0] ?? '').trim().toUpperCase();
  if (!name) return null;

  const params: Record<string, string> = {};
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i]!;
    const eq = seg.indexOf('=');
    if (eq <= 0) continue;
    const key = seg.slice(0, eq).trim().toUpperCase();
    let val = seg.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
      val = val.slice(1, -1);
    }
    params[key] = val;
  }

  return { name, params, value, raw: line };
}

/** Unescape RFC 5545 TEXT property escapes (\n, \N, \,, \;, \\). */
export function unescapeIcsText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1]!;
      if (next === 'n' || next === 'N') {
        out += '\n';
        i++;
        continue;
      }
      if (next === ',' || next === ';' || next === '\\') {
        out += next;
        i++;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/** Escape RFC 5545 TEXT property values. */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold an RFC 5545 line so no segment exceeds 75 UTF-8 octets. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // space prefix on continuation lines uses 1 octet
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join('\r\n ');
}

/** Parse RFC 5545 DATE or DATE-TIME value. */
export function parseIcsDate(
  raw: string,
  params: Record<string, string>,
): IcsDateValue | undefined {
  const clean = raw.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    return {
      raw: clean,
      allDay: true,
      utc: false,
      tzid: params.TZID,
      year,
      month,
      day,
      hour: 0,
      minute: 0,
      second: 0,
      sortMs: Date.UTC(year, month - 1, day, 0, 0, 0),
    };
  }

  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(clean);
  if (!dateTime) return undefined;

  const year = Number(dateTime[1]);
  const month = Number(dateTime[2]);
  const day = Number(dateTime[3]);
  const hour = Number(dateTime[4]);
  const minute = Number(dateTime[5]);
  const second = dateTime[6] ? Number(dateTime[6]) : 0;
  const utc = Boolean(dateTime[7]);

  return {
    raw: clean,
    allDay: params.VALUE?.toUpperCase() === 'DATE',
    utc,
    tzid: utc ? 'UTC' : params.TZID,
    year,
    month,
    day,
    hour,
    minute,
    second,
    sortMs: Date.UTC(year, month - 1, day, hour, minute, second),
  };
}

/** Parse ISO 8601 / RFC 5545 DURATION like -PT15M, PT1H30M, P2D into total minutes (signed). */
export function parseDurationMinutes(raw: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    raw.trim(),
  );
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const weeks = match[2] ? Number(match[2]) : 0;
  const days = match[3] ? Number(match[3]) : 0;
  const hours = match[4] ? Number(match[4]) : 0;
  const minutes = match[5] ? Number(match[5]) : 0;
  const seconds = match[6] ? Number(match[6]) : 0;
  const total = ((weeks * 7 + days) * 24 + hours) * 60 + minutes + Math.round(seconds / 60);
  return sign * total;
}

export function formatMinutesCompact(totalMinutes: number): string {
  const abs = Math.abs(Math.round(totalMinutes));
  if (abs === 0) return s.durationMinutes(0);
  const days = Math.floor(abs / (24 * 60));
  const remAfterDays = abs % (24 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(s.durationDays(days));
  if (hours > 0) parts.push(s.durationHours(hours));
  if (mins > 0) parts.push(s.durationMinutes(mins));
  return parts.join(' ');
}

export function formatAlarmTrigger(raw: string): string {
  const mins = parseDurationMinutes(raw);
  if (mins === null) return raw;
  if (mins === 0) return s.triggerAtStart;
  const compact = formatMinutesCompact(mins);
  return mins < 0 ? s.triggerBefore(compact) : s.triggerAfter(compact);
}

const DAY_MAP: Record<string, string> = {
  MO: s.dayMon,
  TU: s.dayTue,
  WE: s.dayWed,
  TH: s.dayThu,
  FR: s.dayFri,
  SA: s.daySat,
  SU: s.daySun,
};

/** Decode an RFC 5545 RRULE string into a readable summary. */
export function summarizeRrule(rrule: string): string {
  const map: Record<string, string> = {};
  for (const part of rrule.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    map[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
  }

  const freq = map.FREQ?.toUpperCase();
  const interval = map.INTERVAL ? Math.max(1, Number(map.INTERVAL) || 1) : 1;
  const pieces: string[] = [];

  if (freq === 'DAILY') {
    pieces.push(interval > 1 ? s.everyN(interval, s.unitDays) : s.freqDaily);
  } else if (freq === 'WEEKLY') {
    pieces.push(interval > 1 ? s.everyN(interval, s.unitWeeks) : s.freqWeekly);
  } else if (freq === 'MONTHLY') {
    pieces.push(interval > 1 ? s.everyN(interval, s.unitMonths) : s.freqMonthly);
  } else if (freq === 'YEARLY') {
    pieces.push(interval > 1 ? s.everyN(interval, s.unitYears) : s.freqYearly);
  } else {
    return rrule;
  }

  if (map.BYDAY) {
    const days = map.BYDAY.split(',')
      .map((code) => DAY_MAP[code.replace(/^[+-]?\d+/, '').toUpperCase()] ?? code)
      .join(', ');
    if (days) pieces.push(s.onDays(days));
  }

  if (map.COUNT) {
    const n = Number(map.COUNT);
    if (Number.isFinite(n) && n > 0) pieces.push(s.forCount(n));
  } else if (map.UNTIL) {
    const parsedUntil = parseIcsDate(map.UNTIL, {});
    if (parsedUntil) {
      pieces.push(s.untilDate(formatShortDate(parsedUntil)));
    }
  }

  return pieces.join(' · ');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const MONTH_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatShortDate(d: IcsDateValue): string {
  return MONTH_FORMATTER.format(new Date(Date.UTC(d.year, d.month - 1, d.day)));
}

export function formatIsoDate(d: IcsDateValue): string {
  const base = `${d.year}-${pad2(d.month)}-${pad2(d.day)}`;
  if (d.allDay) return base;
  return `${base} ${pad2(d.hour)}:${pad2(d.minute)}${d.utc ? ' UTC' : d.tzid ? ` (${d.tzid})` : ''}`;
}

export function formatEventTimeRange(event: IcsEvent): string {
  if (!event.start) return s.statNone;
  const startDate = formatShortDate(event.start);

  if (event.start.allDay) {
    if (!event.end) return startDate;
    // RFC 5545 all-day DTEND is exclusive (next day); subtract 1 day for human display
    const endExclusiveMs = event.end.sortMs;
    const inclusiveMs =
      endExclusiveMs > event.start.sortMs ? endExclusiveMs - 86400000 : endExclusiveMs;
    if (inclusiveMs <= event.start.sortMs) return startDate;
    const endDateObj = new Date(inclusiveMs);
    const endLabel = MONTH_FORMATTER.format(endDateObj);
    return `${startDate} → ${endLabel}`;
  }

  const startTime = `${pad2(event.start.hour)}:${pad2(event.start.minute)}`;
  const tzSuffix = event.start.utc ? ' UTC' : event.start.tzid ? ` ${event.start.tzid}` : '';
  if (!event.end) return `${startDate}, ${startTime}${tzSuffix}`;

  const sameDay =
    event.start.year === event.end.year &&
    event.start.month === event.end.month &&
    event.start.day === event.end.day;
  const endTime = `${pad2(event.end.hour)}:${pad2(event.end.minute)}`;
  if (sameDay) {
    return `${startDate}, ${startTime}–${endTime}${tzSuffix}`;
  }
  return `${startDate} ${startTime} → ${formatShortDate(event.end)} ${endTime}${tzSuffix}`;
}

function parsePerson(line: ContentLine): IcsPerson {
  const email = line.value.replace(/^mailto:/i, '').trim();
  return {
    email,
    name: line.params.CN ? unescapeIcsText(line.params.CN) : undefined,
    partstat: line.params.PARTSTAT?.toUpperCase(),
    role: line.params.ROLE?.toUpperCase(),
  };
}

/** Parse a complete .ics / iCalendar string into structured events and metadata. */
export function parseIcs(input: string): ParseResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: s.errorEmpty };

  const lines = unfoldIcsLines(trimmed);
  const hasCalendar = lines.some((line) => /^BEGIN:VCALENDAR\s*$/i.test(line));
  const hasEvent = lines.some((line) => /^BEGIN:VEVENT\s*$/i.test(line));
  if (!hasCalendar && !hasEvent) {
    return { ok: false, error: s.errorNotIcs };
  }

  let calName: string | undefined;
  let prodId: string | undefined;
  let version: string | undefined;
  let method: string | undefined;
  let timezoneCount = 0;

  const events: IcsEvent[] = [];
  const stack: string[] = [];
  let currentEvent: IcsEvent | null = null;
  let currentAlarm: IcsAlarm | null = null;

  for (const rawLine of lines) {
    const parsed = parseContentLine(rawLine);
    if (!parsed) continue;

    if (parsed.name === 'BEGIN') {
      const comp = parsed.value.trim().toUpperCase();
      stack.push(comp);
      if (comp === 'VTIMEZONE') {
        timezoneCount++;
      } else if (comp === 'VEVENT') {
        currentEvent = {
          uid: '',
          summary: '',
          attendees: [],
          alarms: [],
          categories: [],
          rawLines: [rawLine],
        };
      } else if (comp === 'VALARM' && currentEvent) {
        currentAlarm = {
          action: 'DISPLAY',
          trigger: '',
          triggerLabel: '',
        };
        currentEvent.rawLines.push(rawLine);
      }
      continue;
    }

    if (parsed.name === 'END') {
      const comp = parsed.value.trim().toUpperCase();
      if (comp === 'VALARM' && currentAlarm && currentEvent) {
        currentEvent.rawLines.push(rawLine);
        if (currentAlarm.trigger) {
          currentEvent.alarms.push(currentAlarm);
        }
        currentAlarm = null;
      } else if (comp === 'VEVENT' && currentEvent) {
        currentEvent.rawLines.push(rawLine);
        // Compute duration
        if (currentEvent.start && currentEvent.end) {
          const diffMins = Math.round(
            (currentEvent.end.sortMs - currentEvent.start.sortMs) / 60000,
          );
          if (diffMins > 0) {
            currentEvent.durationLabel = formatMinutesCompact(diffMins);
          }
        } else if (currentEvent.durationRaw) {
          const mins = parseDurationMinutes(currentEvent.durationRaw);
          if (mins !== null && mins > 0) {
            currentEvent.durationLabel = formatMinutesCompact(mins);
          }
        }
        if (!currentEvent.summary) currentEvent.summary = s.untitledEvent;
        events.push(currentEvent);
        currentEvent = null;
      }
      stack.pop();
      continue;
    }

    const top = stack[stack.length - 1];

    if (top === 'VALARM' && currentAlarm && currentEvent) {
      currentEvent.rawLines.push(rawLine);
      if (parsed.name === 'ACTION') currentAlarm.action = parsed.value.trim().toUpperCase();
      if (parsed.name === 'TRIGGER') {
        currentAlarm.trigger = parsed.value.trim();
        currentAlarm.triggerLabel = formatAlarmTrigger(parsed.value.trim());
      }
      if (parsed.name === 'DESCRIPTION') currentAlarm.description = unescapeIcsText(parsed.value);
      continue;
    }

    if (top === 'VEVENT' && currentEvent) {
      currentEvent.rawLines.push(rawLine);
      switch (parsed.name) {
        case 'UID':
          currentEvent.uid = parsed.value.trim();
          break;
        case 'SUMMARY':
          currentEvent.summary = unescapeIcsText(parsed.value).trim();
          break;
        case 'DESCRIPTION':
          currentEvent.description = unescapeIcsText(parsed.value).trim();
          break;
        case 'LOCATION':
          currentEvent.location = unescapeIcsText(parsed.value).trim();
          break;
        case 'URL':
          currentEvent.url = parsed.value.trim();
          break;
        case 'STATUS':
          currentEvent.status = parsed.value.trim().toUpperCase();
          break;
        case 'DTSTART':
          currentEvent.start = parseIcsDate(parsed.value, parsed.params);
          break;
        case 'DTEND':
          currentEvent.end = parseIcsDate(parsed.value, parsed.params);
          break;
        case 'DURATION':
          currentEvent.durationRaw = parsed.value.trim();
          break;
        case 'RRULE':
          currentEvent.rrule = parsed.value.trim();
          currentEvent.rruleSummary = summarizeRrule(parsed.value.trim());
          break;
        case 'ORGANIZER':
          currentEvent.organizer = parsePerson(parsed);
          break;
        case 'ATTENDEE':
          currentEvent.attendees.push(parsePerson(parsed));
          break;
        case 'CATEGORIES':
          currentEvent.categories.push(
            ...parsed.value
              .split(',')
              .map((c) => unescapeIcsText(c).trim())
              .filter(Boolean),
          );
          break;
      }
      continue;
    }

    if (top === 'VCALENDAR') {
      if (parsed.name === 'X-WR-CALNAME') calName = unescapeIcsText(parsed.value).trim();
      if (parsed.name === 'PRODID') prodId = parsed.value.trim();
      if (parsed.name === 'VERSION') version = parsed.value.trim();
      if (parsed.name === 'METHOD') method = parsed.value.trim().toUpperCase();
    }
  }

  if (events.length === 0) {
    return { ok: false, error: s.errorNoEvents };
  }

  // Sort chronologically by start date while preserving order for undated events
  events.sort((a, b) => (a.start?.sortMs ?? Infinity) - (b.start?.sortMs ?? Infinity));

  const dated = events.filter((e) => e.start !== undefined);
  const earliest = dated[0]?.start;
  const latest = dated.reduce<IcsDateValue | undefined>((acc, ev) => {
    const candidate = ev.end ?? ev.start;
    if (!candidate) return acc;
    if (!acc || candidate.sortMs > acc.sortMs) return candidate;
    return acc;
  }, earliest);

  const spanDays =
    earliest && latest ? Math.max(1, Math.ceil((latest.sortMs - earliest.sortMs) / 86400000)) : 0;

  return {
    ok: true,
    calendar: {
      name: calName,
      prodId,
      version,
      method,
      timezoneCount,
      events,
      stats: {
        eventCount: events.length,
        recurringCount: events.filter((e) => Boolean(e.rrule)).length,
        attendeeCount: events.reduce((sum, e) => sum + e.attendees.length, 0),
        alarmCount: events.reduce((sum, e) => sum + e.alarms.length, 0),
        earliestLabel: earliest ? formatShortDate(earliest) : s.statNone,
        latestLabel: latest ? formatShortDate(latest) : s.statNone,
        spanDays,
      },
    },
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportCalendarToCsv(calendar: ParsedCalendar): string {
  const header =
    'summary,start,end,all_day,timezone,duration,location,status,recurrence,organizer,attendees,description,url,uid';
  const rows = [header];
  for (const ev of calendar.events) {
    const tz = ev.start?.tzid ?? (ev.start?.utc ? 'UTC' : '');
    const organizer = ev.organizer
      ? ev.organizer.name
        ? `${ev.organizer.name} <${ev.organizer.email}>`
        : ev.organizer.email
      : '';
    const attendees = ev.attendees
      .map((a) => (a.name ? `${a.name} <${a.email}>` : a.email))
      .join('; ');
    rows.push(
      [
        ev.summary,
        ev.start ? formatIsoDate(ev.start) : '',
        ev.end ? formatIsoDate(ev.end) : '',
        ev.start?.allDay ? 'true' : 'false',
        tz,
        ev.durationLabel ?? '',
        ev.location ?? '',
        ev.status ?? '',
        ev.rruleSummary ?? ev.rrule ?? '',
        organizer,
        attendees,
        ev.description ?? '',
        ev.url ?? '',
        ev.uid,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

export function exportCalendarToJson(calendar: ParsedCalendar): string {
  const payload = {
    calendar: {
      name: calendar.name ?? null,
      method: calendar.method ?? null,
      version: calendar.version ?? '2.0',
      eventCount: calendar.events.length,
    },
    events: calendar.events.map((ev) => ({
      uid: ev.uid || null,
      summary: ev.summary,
      start: ev.start ? formatIsoDate(ev.start) : null,
      end: ev.end ? formatIsoDate(ev.end) : null,
      allDay: Boolean(ev.start?.allDay),
      timezone: ev.start?.tzid ?? (ev.start?.utc ? 'UTC' : null),
      duration: ev.durationLabel ?? null,
      location: ev.location ?? null,
      status: ev.status ?? null,
      rrule: ev.rrule ?? null,
      recurrence: ev.rruleSummary ?? null,
      organizer: ev.organizer ?? null,
      attendees: ev.attendees,
      alarms: ev.alarms.map((a) => ({
        action: a.action,
        trigger: a.trigger,
        label: a.triggerLabel,
        description: a.description ?? null,
      })),
      url: ev.url ?? null,
      description: ev.description ?? null,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/** Wrap one or more parsed VEVENTs in a clean RFC 5545 VCALENDAR envelope. */
export function exportEventsToIcs(events: IcsEvent[], calName?: string, method?: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    code`PRODID:-//ICS Calendar Tool//Export//EN`,
    'CALSCALE:GREGORIAN',
  ];
  if (method) lines.push(`METHOD:${method}`);
  if (calName) lines.push(`X-WR-CALNAME:${escapeIcsText(calName)}`);
  for (const ev of events) {
    lines.push(...ev.rawLines);
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function exportCalendar(
  calendar: ParsedCalendar,
  format: ExportFormat,
): { content: string; extension: string; mimeType: string } {
  if (format === 'csv') {
    return {
      content: exportCalendarToCsv(calendar),
      extension: 'csv',
      mimeType: 'text/csv;charset=utf-8',
    };
  }
  if (format === 'json') {
    return {
      content: exportCalendarToJson(calendar),
      extension: 'json',
      mimeType: 'application/json;charset=utf-8',
    };
  }
  return {
    content: exportEventsToIcs(calendar.events, calendar.name, calendar.method),
    extension: 'ics',
    mimeType: 'text/calendar;charset=utf-8',
  };
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function formatCompactYmd(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function formatCompactHm(hm: string): string {
  const clean = hm.replace(/:/g, '').trim();
  return clean.length === 4 ? `${clean}00` : clean.padEnd(6, '0').slice(0, 6);
}

export type BuildIcsResult = { ok: true; ics: string } | { ok: false; error: string };

/** Build a standards-compliant RFC 5545 .ics file from the Create Event form. */
export function buildIcsFromDraft(draft: BuilderDraft, now = new Date()): BuildIcsResult {
  const title = draft.summary.trim();
  if (!title) return { ok: false, error: s.errorBuilderTitle };

  const startKey = draft.allDay
    ? `${draft.startDate}T00:00`
    : `${draft.startDate}T${draft.startTime || '09:00'}`;
  const endKey = draft.allDay
    ? `${draft.endDate}T00:00`
    : `${draft.endDate}T${draft.endTime || '10:00'}`;
  if (endKey < startKey) {
    return { ok: false, error: s.errorBuilderDates };
  }

  const dtstamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'event';
  const uid = `${slug}-${formatCompactYmd(draft.startDate)}@calendar.local`;

  const attendeeEmails = draft.attendees
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    code`PRODID:-//ICS Calendar Tool//Builder//EN`,
    'CALSCALE:GREGORIAN',
    attendeeEmails.length > 0 ? 'METHOD:REQUEST' : 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
  ];

  if (draft.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${formatCompactYmd(draft.startDate)}`);
    // RFC 5545 all-day DTEND is exclusive (+1 day after final inclusive day)
    lines.push(`DTEND;VALUE=DATE:${addDaysYmd(draft.endDate, 1)}`);
  } else if (draft.timezone === 'UTC') {
    lines.push(`DTSTART:${formatCompactYmd(draft.startDate)}T${formatCompactHm(draft.startTime)}Z`);
    lines.push(`DTEND:${formatCompactYmd(draft.endDate)}T${formatCompactHm(draft.endTime)}Z`);
  } else if (draft.timezone === 'FLOATING') {
    lines.push(`DTSTART:${formatCompactYmd(draft.startDate)}T${formatCompactHm(draft.startTime)}`);
    lines.push(`DTEND:${formatCompactYmd(draft.endDate)}T${formatCompactHm(draft.endTime)}`);
  } else {
    lines.push(
      `DTSTART;TZID=${draft.timezone}:${formatCompactYmd(draft.startDate)}T${formatCompactHm(draft.startTime)}`,
    );
    lines.push(
      `DTEND;TZID=${draft.timezone}:${formatCompactYmd(draft.endDate)}T${formatCompactHm(draft.endTime)}`,
    );
  }

  lines.push(`SUMMARY:${escapeIcsText(title)}`);
  lines.push('STATUS:CONFIRMED');

  if (draft.location.trim()) {
    lines.push(`LOCATION:${escapeIcsText(draft.location.trim())}`);
  }
  if (draft.description.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(draft.description.trim())}`);
  }
  if (draft.url.trim()) {
    lines.push(`URL:${draft.url.trim()}`);
  }
  if (draft.organizer.trim()) {
    lines.push(code`ORGANIZER:mailto:${draft.organizer.trim()}`);
  }
  for (const email of attendeeEmails) {
    lines.push(code`ATTENDEE;RSVP=TRUE;PARTSTAT=NEEDS-ACTION:mailto:${email}`);
  }
  if (draft.repeat !== 'NONE') {
    const count = Math.max(2, Math.min(365, Math.round(draft.repeatCount || 5)));
    lines.push(`RRULE:FREQ=${draft.repeat};COUNT=${count}`);
  }
  if (draft.reminder !== 'NONE') {
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`TRIGGER:${draft.reminder}`);
    lines.push(`DESCRIPTION:${escapeIcsText(title)}`);
    lines.push('END:VALARM');
  }

  lines.push('END:VEVENT');
  lines.push('END:VCALENDAR');

  return { ok: true, ics: lines.map(foldIcsLine).join('\r\n') + '\r\n' };
}

export function slugifyFilename(title: string, fallback = 'calendar'): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return slug || fallback;
}
