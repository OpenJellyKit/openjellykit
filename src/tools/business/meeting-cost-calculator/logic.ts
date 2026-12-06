import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Repeats = Inputs['repeats'];

/** Meetings a year for each repeat choice: 250 working days, 52 weeks, 26 fortnights, 12 months. */
export const MEETINGS_A_YEAR: Record<Repeats, number> = {
  once: 1,
  daily: 250,
  weekly: 52,
  fortnightly: 26,
  monthly: 12,
};

const MAX_PAY = 1e9;

export type MeetingRates = {
  /** What one attendee costs per hour, overhead included. */
  personHourly: number;
  /** What the whole room costs per hour. */
  hourly: number;
  perSecond: number;
};

/** The cost of the people in the room per unit of time. */
export function meetingRates(values: Inputs): MeetingRates {
  if (!Number.isInteger(values.attendees) || values.attendees < 1 || values.attendees > 10_000) {
    throw new ToolError(s.enterAttendees);
  }
  if (!Number.isFinite(values.overhead) || values.overhead < 0 || values.overhead > 500) {
    throw new ToolError(s.enterOverhead);
  }
  let pay: number;
  if (values.basis === 'annual') {
    if (!Number.isFinite(values.salary) || values.salary <= 0) throw new ToolError(s.enterPay);
    if (values.salary > MAX_PAY) throw new ToolError(s.payTooLarge);
    if (
      !Number.isFinite(values.hoursPerYear) ||
      values.hoursPerYear < 1 ||
      values.hoursPerYear > 8760
    ) {
      throw new ToolError(s.enterHours);
    }
    pay = values.salary / values.hoursPerYear;
  } else {
    if (!Number.isFinite(values.hourlyRate) || values.hourlyRate <= 0) {
      throw new ToolError(s.enterPay);
    }
    if (values.hourlyRate > MAX_PAY) throw new ToolError(s.payTooLarge);
    pay = values.hourlyRate;
  }
  const personHourly = pay * (1 + values.overhead / 100);
  const hourly = personHourly * values.attendees;
  return { personHourly, hourly, perSecond: hourly / 3600 };
}

/** The cost of `elapsedMs` of meeting at the given rates. */
export function costAfter(rates: MeetingRates, elapsedMs: number): number {
  return (rates.perSecond * Math.max(0, elapsedMs)) / 1000;
}

const money = (value: number) => formatFixed(value, 2);

export function meetingReadout(values: Inputs): Readout {
  const rates = meetingRates(values);
  if (!Number.isFinite(values.minutes) || values.minutes < 1 || values.minutes > 1440) {
    throw new ToolError(s.enterDuration);
  }
  const planned = (rates.hourly * values.minutes) / 60;
  const yearly = MEETINGS_A_YEAR[values.repeats];
  const lengths = [...new Set([15, 30, 45, 60, 90, 120, values.minutes])].sort((a, b) => a - b);
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.plannedCost,
            value: money(planned),
            hint: s.plannedHint(formatNumber(values.minutes)),
          },
          { label: s.perHour, value: money(rates.hourly) },
          { label: s.perMinute, value: money(rates.hourly / 60) },
          ...(values.repeats === 'once'
            ? []
            : [{ label: s.perYear, value: money(planned * yearly), hint: s.perYearHint(yearly) }]),
        ],
      },
      {
        kind: 'rows',
        title: s.breakdown,
        rows: [
          { label: s.perPersonHour, value: money(rates.personHourly), mono: true },
          {
            label: s.perPerson,
            value: money((rates.personHourly * values.minutes) / 60),
            mono: true,
          },
          {
            label: s.personHours,
            value: formatNumber((values.attendees * values.minutes) / 60, 2),
            mono: true,
          },
        ],
      },
      {
        kind: 'table',
        title: s.byLength,
        columns: [s.length, s.total],
        rows: lengths.map((minutes) => [
          s.minutesValue(minutes),
          money((rates.hourly * minutes) / 60),
        ]),
        numeric: [1],
      },
    ],
  };
}
