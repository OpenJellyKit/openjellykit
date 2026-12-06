import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { costAfter, meetingRates, meetingReadout } from './logic';
import { fields, type Inputs } from './options';

const defaults: Inputs = defaultValues(fields);

describe('meetingRates', () => {
  it('turns an annual salary into an hourly cost for the room', () => {
    // 6 people at 80,000 over 2,080 hours: 38.4615… each, 230.769… for the room.
    const rates = meetingRates(defaults);
    expect(rates.personHourly).toBeCloseTo(38.461538, 5);
    expect(rates.hourly).toBeCloseTo(230.769231, 5);
    expect(rates.perSecond * 3600).toBeCloseTo(rates.hourly, 10);
  });

  it('uses an hourly rate and adds overhead', () => {
    const rates = meetingRates({ ...defaults, basis: 'hourly', hourlyRate: 50, overhead: 30 });
    expect(rates.personHourly).toBeCloseTo(65, 10);
    expect(rates.hourly).toBeCloseTo(390, 10);
  });

  it('handles one attendee and the largest room', () => {
    expect(meetingRates({ ...defaults, attendees: 1 }).hourly).toBeCloseTo(80_000 / 2080, 10);
    expect(meetingRates({ ...defaults, attendees: 10_000 }).hourly).toBeCloseTo(
      (80_000 / 2080) * 10_000,
      6,
    );
  });

  it.each([
    [{ attendees: 0 }, 'Enter 1 to 10,000 attendees.'],
    [{ attendees: 2.5 }, 'Enter 1 to 10,000 attendees.'],
    [{ attendees: 10_001 }, 'Enter 1 to 10,000 attendees.'],
    [{ salary: 0 }, 'Enter an average pay greater than zero.'],
    [{ salary: Number.NaN }, 'Enter an average pay greater than zero.'],
    [{ salary: 2e9 }, 'That pay is too large to calculate.'],
    [{ hoursPerYear: 0 }, 'Enter 1 to 8,760 paid hours a year.'],
    [{ hoursPerYear: 9000 }, 'Enter 1 to 8,760 paid hours a year.'],
    [{ basis: 'hourly' as const, hourlyRate: -1 }, 'Enter an average pay greater than zero.'],
    [{ overhead: -5 }, 'Enter an overhead from 0% to 500%.'],
    [{ overhead: 501 }, 'Enter an overhead from 0% to 500%.'],
  ])('rejects %o', (input, message) => {
    expect(() => meetingRates({ ...defaults, ...input })).toThrow(new ToolError(message));
  });
});

describe('costAfter', () => {
  it('prices elapsed time and never goes negative', () => {
    const rates = meetingRates({ ...defaults, basis: 'hourly', hourlyRate: 36, attendees: 10 });
    expect(costAfter(rates, 60_000)).toBeCloseTo(6, 10);
    expect(costAfter(rates, 3_600_000)).toBeCloseTo(360, 10);
    expect(costAfter(rates, -5)).toBe(0);
  });
});

describe('meetingReadout', () => {
  it('leads with the planned meeting and lists lengths', () => {
    const readout = meetingReadout(defaults);
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('230.77');
    expect(stats?.kind === 'stats' && stats.stats).toHaveLength(3);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[0]).toEqual(['15 min', '57.69']);
  });

  it('adds the yearly cost for a repeating meeting and an odd length', () => {
    const readout = meetingReadout({ ...defaults, repeats: 'weekly', minutes: 25 });
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[3]?.value).toBe('5,000.00');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toContain('25 min');
  });

  it('rejects a length out of range', () => {
    expect(() => meetingReadout({ ...defaults, minutes: 0 })).toThrow(
      new ToolError('Enter a length from 1 to 1,440 minutes.'),
    );
  });
});
