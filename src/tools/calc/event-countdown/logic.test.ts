import { describe, expect, it } from 'vitest';
import { countdownView, eventName, eventReadout, resolveTarget } from './logic';
import type { Options } from './options';

const base: Options = { name: 'New Year', date: '2027-01-01', time: '00:00', zone: 'local' };

describe('resolveTarget', () => {
  it('uses the viewer’s zone for “each viewer’s own time”', () => {
    expect(resolveTarget(base, 'Asia/Tokyo').instant).toBe(Date.UTC(2026, 11, 31, 15));
    expect(resolveTarget(base, 'America/New_York').instant).toBe(Date.UTC(2027, 0, 1, 5));
  });

  it('fixes one moment for a named zone', () => {
    const options = { ...base, zone: 'Europe/London' };
    expect(resolveTarget(options, 'Asia/Tokyo').instant).toBe(Date.UTC(2027, 0, 1));
    expect(resolveTarget(options, 'America/New_York').instant).toBe(Date.UTC(2027, 0, 1));
  });

  it('refuses bad dates and times', () => {
    expect(() => resolveTarget({ ...base, date: '' }, 'UTC')).toThrow('Enter a date.');
    expect(() => resolveTarget({ ...base, date: '2027-02-29' }, 'UTC')).toThrow(
      'not a day in the calendar',
    );
    expect(() => resolveTarget({ ...base, time: '7pm' }, 'UTC')).toThrow('is not a time of day');
  });
});

describe('countdownView', () => {
  const target = resolveTarget({ ...base, zone: 'UTC' }, 'UTC');

  it('counts down, rounding partial seconds up', () => {
    const view = countdownView(target, Date.UTC(2026, 11, 30, 22, 58, 59, 600), 'UTC');
    expect(view.past).toBe(false);
    expect(view.parts).toMatchObject({ days: 1, hours: 1, minutes: 1, seconds: 1 });
    expect(view.calendarDays).toBe(2);
  });

  it('shows zero at the moment and counts up after', () => {
    const at = countdownView(target, target.instant, 'UTC');
    expect(at.past).toBe(true);
    expect(at.parts).toMatchObject({ days: 0, hours: 0, minutes: 0, seconds: 0 });
    const after = countdownView(target, target.instant + 90_061_999, 'UTC');
    expect(after.parts).toMatchObject({ days: 1, hours: 1, minutes: 1, seconds: 1 });
    expect(countdownView(target, target.instant - 400, 'UTC').parts.seconds).toBe(1);
  });

  it('copes with targets centuries away', () => {
    const far = resolveTarget({ ...base, date: '9999-12-31', time: '23:59', zone: 'UTC' }, 'UTC');
    const view = countdownView(far, Date.UTC(2026, 0, 1), 'UTC');
    expect(view.calendarDays).toBe(2912442);
    expect(view.parts.days).toBe(2912442);
  });
});

describe('eventReadout', () => {
  it('describes the target and, for a named zone, the viewer’s time', () => {
    const readout = eventReadout({ ...base, zone: 'Europe/London' }, 'Asia/Tokyo');
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows).toEqual([
      { label: 'Target', value: 'Fri 2027-01-01, 00:00 (London)' },
      { label: 'In your time', value: 'Fri 2027-01-01, 09:00 (Tokyo)' },
    ]);
  });

  it('warns when the clocks skip the chosen time', () => {
    const readout = eventReadout(
      { ...base, date: '2027-03-14', time: '02:15', zone: 'America/New_York' },
      'America/New_York',
    );
    expect(readout.sections.some((s) => s.kind === 'note' && s.text.includes('uses 03:15'))).toBe(
      true,
    );
  });

  it('trims the name and allows emoji and other scripts', () => {
    expect(eventName({ ...base, name: '  🎉 新年  ' })).toBe('🎉 新年');
    expect(eventName({ ...base, name: '   ' })).toBe('');
  });
});
