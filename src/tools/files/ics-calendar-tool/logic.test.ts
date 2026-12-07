import { describe, expect, it } from 'vitest';
import {
  buildIcsFromDraft,
  escapeIcsText,
  exportCalendar,
  foldIcsLine,
  formatAlarmTrigger,
  parseIcs,
  summarizeRrule,
  unescapeIcsText,
  unfoldIcsLines,
} from './logic';
import { s } from './strings';

describe('files/ics-calendar-tool logic', () => {
  it('unfolds RFC 5545 folded lines across CRLF and LF continuations', () => {
    const raw =
      'BEGIN:VCALENDAR\r\nSUMMARY:Long title that\r\n  continues here\r\n\twith a tab\r\nEND:VCALENDAR';
    const lines = unfoldIcsLines(raw);
    expect(lines).toEqual([
      'BEGIN:VCALENDAR',
      'SUMMARY:Long title that continues herewith a tab',
      'END:VCALENDAR',
    ]);
  });

  it('escapes and unescapes RFC 5545 text cleanly', () => {
    const original = 'Line 1, with comma; semi \\ slash\nLine 2';
    const escaped = escapeIcsText(original);
    expect(escaped).toBe('Line 1\\, with comma\\; semi \\\\ slash\\nLine 2');
    expect(unescapeIcsText(escaped)).toBe(original);
  });

  it('folds lines longer than 75 UTF-8 octets with CRLF + leading space', () => {
    const longLine = `DESCRIPTION:${'A'.repeat(180)}`;
    const folded = foldIcsLine(longLine);
    const segments = folded.split('\r\n');
    expect(segments.length).toBeGreaterThan(2);
    for (const seg of segments) {
      expect(new TextEncoder().encode(seg).length).toBeLessThanOrEqual(75);
    }
    expect(unfoldIcsLines(folded)[0]).toBe(longLine);
  });

  it('parses the multi-event sprint sample with TZID, attendees, alarms, and RRULE', () => {
    const res = parseIcs(s.sampleSprintText);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.calendar.name).toBe('Product Sprint 14');
    expect(res.calendar.stats.eventCount).toBe(3);
    expect(res.calendar.stats.recurringCount).toBe(1);
    expect(res.calendar.stats.attendeeCount).toBe(2);
    expect(res.calendar.stats.alarmCount).toBe(2);

    const kickoff = res.calendar.events[0]!;
    expect(kickoff.summary).toBe('Sprint 14 Kickoff & Scope Lock');
    expect(kickoff.start?.tzid).toBe('America/New_York');
    expect(kickoff.durationLabel).toBe('1h');
    expect(kickoff.organizer?.name).toBe('Maya Chen');
    expect(kickoff.attendees[0]?.partstat).toBe('ACCEPTED');
    expect(kickoff.alarms[0]?.triggerLabel).toBe('15m before');

    const standup = res.calendar.events[1]!;
    expect(standup.rruleSummary).toBe('Weekly · on Tue, Thu · 6 times');
  });

  it('parses all-day DATE events and exports cleanly to CSV, JSON, and ICS', () => {
    const res = parseIcs(s.sampleHolidaysText);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.calendar.events[0]?.start?.allDay).toBe(true);

    const csv = exportCalendar(res.calendar, 'csv');
    expect(csv.extension).toBe('csv');
    expect(csv.content).toContain('Annual Design & Engineering Offsite');
    expect(csv.content).toContain(',true,');

    const json = exportCalendar(res.calendar, 'json');
    const parsedJson = JSON.parse(json.content) as { events: Array<{ summary: string }> };
    expect(parsedJson.events).toHaveLength(2);

    const ics = exportCalendar(res.calendar, 'ics');
    expect(ics.content).toContain('BEGIN:VCALENDAR\r\n');
    expect(parseIcs(ics.content).ok).toBe(true);
  });

  it('summarizes RRULE intervals and alarm triggers', () => {
    expect(summarizeRrule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;COUNT=10')).toBe(
      'Every 2 weeks · on Mon, Fri · 10 times',
    );
    expect(summarizeRrule('FREQ=MONTHLY;UNTIL=20261231T000000Z')).toContain('Monthly');
    expect(formatAlarmTrigger('-PT15M')).toBe('15m before');
    expect(formatAlarmTrigger('-P1D')).toBe('1d before');
    expect(formatAlarmTrigger('PT0S')).toBe('At event start');
  });

  it('builds a valid RFC 5545 .ics from a draft and round-trips through parseIcs', () => {
    const built = buildIcsFromDraft(
      {
        summary: 'Design Critique, Q4',
        allDay: false,
        startDate: '2026-09-10',
        startTime: '14:00',
        endDate: '2026-09-10',
        endTime: '15:30',
        timezone: 'UTC',
        location: 'Room 2A',
        organizer: 'lead@example.com',
        attendees: 'a@example.com, b@example.com',
        repeat: 'WEEKLY',
        repeatCount: 5,
        reminder: '-PT30M',
        url: 'https://example.com/critique',
        description: 'Bring prototypes.\nFocus on mobile flows.',
      },
      new Date('2026-09-01T12:00:00Z'),
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.ics).toContain('METHOD:REQUEST');
    expect(built.ics).toContain('RRULE:FREQ=WEEKLY;COUNT=5');
    expect(built.ics).toContain('TRIGGER:-PT30M');

    const roundTrip = parseIcs(built.ics);
    expect(roundTrip.ok).toBe(true);
    if (!roundTrip.ok) return;
    const ev = roundTrip.calendar.events[0]!;
    expect(ev.summary).toBe('Design Critique, Q4');
    expect(ev.durationLabel).toBe('1h 30m');
    expect(ev.attendees).toHaveLength(2);
    expect(ev.alarms[0]?.triggerLabel).toBe('30m before');
  });

  it('rejects empty, invalid, and inverted-date inputs cleanly', () => {
    expect(parseIcs('').ok).toBe(false);
    expect(parseIcs('hello world').ok).toBe(false);
    expect(parseIcs('BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR').ok).toBe(false);

    const badDraft = buildIcsFromDraft({
      summary: 'Backwards',
      allDay: false,
      startDate: '2026-09-10',
      startTime: '15:00',
      endDate: '2026-09-10',
      endTime: '14:00',
      timezone: 'UTC',
      location: '',
      organizer: '',
      attendees: '',
      repeat: 'NONE',
      repeatCount: 2,
      reminder: 'NONE',
      url: '',
      description: '',
    });
    expect(badDraft.ok).toBe(false);
  });
});
