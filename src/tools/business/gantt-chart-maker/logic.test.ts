import { describe, expect, it } from 'vitest';
import { formatDate, fromDayNumber, parseDate, toDayNumber } from '@/engines/calendar-date';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  MAX_TASKS,
  MAX_WIDTH,
  chartToSvg,
  describePlan,
  endOf,
  layoutChart,
  parseTasks,
  planFrom,
  scheduleToCsv,
} from './logic';
import { fields, type Options } from './options';

const defaults: Options = defaultValues(fields);
const day = (text: string) => toDayNumber(parseDate(text));
const iso = (value: number) => formatDate(fromDayNumber(value));
const plan = (tasks: string, workdays = false) => planFrom({ tasks, workdays });

describe('endOf', () => {
  it('counts calendar days inclusively', () => {
    expect(iso(endOf(day('2026-01-05'), 5, false))).toBe('2026-01-09');
    expect(iso(endOf(day('2026-02-27'), 3, false))).toBe('2026-03-01');
  });

  it('skips weekends when counting working days', () => {
    // Friday 9 January plus three working days ends on Tuesday 13 January.
    expect(iso(endOf(day('2026-01-09'), 3, true))).toBe('2026-01-13');
    // A start on a Saturday counts from the Monday.
    expect(iso(endOf(day('2026-01-10'), 1, true))).toBe('2026-01-12');
    expect(iso(endOf(day('2026-01-05'), 10, true))).toBe('2026-01-16');
  });

  it('gives a milestone no length', () => {
    expect(endOf(100, 0, true)).toBe(99);
  });
});

describe('parseTasks', () => {
  it('reads bars, tabs, comments, weeks and end dates', () => {
    const drafts = parseTasks(
      '# heading\n\nA | 2026-01-05 | 2w |\nB\t\t2026-02-01\tA, #1\n  C | 2026-03-01 | 0',
      false,
    );
    expect(drafts.map((draft) => [draft.line, draft.name, draft.length, draft.dependsOn])).toEqual([
      [3, 'A', 14, []],
      [4, 'B', null, ['A', '#1']],
      [5, 'C', 0, []],
    ]);
    expect(drafts[1]?.end).toBe(day('2026-02-01'));
    expect(parseTasks('A | 2026-01-05 | 2 weeks', true)[0]?.length).toBe(10);
  });

  it('keeps Unicode names', () => {
    expect(parseTasks('Café 設計 🚀 | 2026-01-05 | 3d', false)[0]?.name).toBe('Café 設計 🚀');
  });

  it.each([
    ['', 'Add at least one task, one per line.'],
    ['# only a comment', 'Add at least one task, one per line.'],
    [
      'Design 2026-01-05 5d',
      'Line 1 has no columns. Separate them with a vertical bar |, as in: Design | 2026-03-02 | 5d',
    ],
    [' | 2026-01-05 | 5d', 'Line 1 has no task name.'],
    [
      'A | 2026-02-30 | 5d',
      '“2026-02-30” on line 1 is not a start date. Write dates as YYYY-MM-DD.',
    ],
    [
      'A | 2026-01-05 | soon',
      '“soon” on line 1 is not a length or an end date. Write 5d, 2w, 0 for a milestone, or a date as YYYY-MM-DD.',
    ],
    ['A | 2026-01-05 | 5000d', 'The task on line 1 is longer than 3660 days.'],
    [
      `${'x'.repeat(81)} | 2026-01-05 | 1d`,
      'The task name on line 1 is longer than 80 characters.',
    ],
  ])('rejects %j', (text, message) => {
    expect(() => parseTasks(text, false)).toThrow(new ToolError(message));
  });

  it('caps the number of tasks', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => `T${index} | 2026-01-05 | 1d`).join('\n');
    expect(parseTasks(many(MAX_TASKS), false)).toHaveLength(MAX_TASKS);
    expect(() => parseTasks(many(MAX_TASKS + 1), false)).toThrow(
      new ToolError(`A chart can hold up to ${MAX_TASKS} tasks.`),
    );
  });
});

describe('schedule', () => {
  it('starts dependent tasks after their latest predecessor', () => {
    const result = plan('A | 2026-01-05 | 3d\nB | 2026-01-05 | 5d\nC | | 2d | A, b');
    const c = result.tasks[2];
    expect(c && [iso(c.start), iso(c.end)]).toEqual(['2026-01-10', '2026-01-11']);
    expect(c?.dependsOn).toEqual([0, 1]);
  });

  it('moves a dependent start past the weekend with working days', () => {
    const result = plan('A | 2026-01-05 | 5d\nB | | 2d | A\nM | | 0 | B', true);
    const [, b, m] = result.tasks;
    expect(b && [iso(b.start), iso(b.end)]).toEqual(['2026-01-12', '2026-01-13']);
    expect(m?.milestone).toBe(true);
    expect(m && iso(m.start)).toBe('2026-01-14');
    expect(iso(result.last - 1)).toBe('2026-01-14');
  });

  it('resolves references by position and in any order', () => {
    const result = plan('Late | | 1d | #2\nEarly | 2026-03-02 | 1d');
    expect(result.tasks[0] && iso(result.tasks[0].start)).toBe('2026-03-03');
  });

  it('warns when a fixed start is earlier than a predecessor ends', () => {
    const result = plan('A | 2026-01-05 | 5d\nB | 2026-01-07 | 2d | A');
    expect(result.warnings).toEqual([
      '“B” is set to start on 2026-01-07, before the task it depends on ends on 2026-01-09.',
    ]);
  });

  it.each([
    [
      'A | 2026-01-05 | 1d\na | 2026-01-05 | 1d',
      'Two tasks are called “a”. Give each one its own name.',
    ],
    ['A | | 1d', '“A” needs a start date or a task it depends on.'],
    ['A | 2026-01-05 | 1d | Z', '“A” depends on “Z”, which is not a task in the list.'],
    ['A | 2026-01-05 | 1d | 9', '“A” depends on “9”, which is not a task in the list.'],
    ['A | 2026-01-05 | 1d | A', '“A” cannot depend on itself.'],
    ['A | 2026-01-05 | 2026-01-01', '“A” ends before it starts.'],
    [
      'A | | 1d | C\nB | | 1d | A\nC | | 1d | B',
      'These tasks depend on each other in a circle: A → C → B → A.',
    ],
    [
      'A | 2020-01-01 | 1d\nB | 2031-01-01 | 1d',
      'The chart would span more than 3660 days. Split the plan into smaller charts.',
    ],
  ])('rejects %j', (text, message) => {
    expect(() => plan(text)).toThrow(new ToolError(message));
  });

  it('handles a chain as long as the limit allows', () => {
    const lines = ['T0 | 2026-01-05 | 1d'];
    for (let index = 1; index < MAX_TASKS; index += 1)
      lines.push(`T${index} | | 1d | T${index - 1}`);
    const result = plan(lines.join('\n'));
    expect(result.last - result.first).toBe(MAX_TASKS);
  });
});

describe('layout and output', () => {
  it('lays out the sample within the canvas limits', () => {
    const result = planFrom(defaults);
    expect(describePlan(result)).toBe('7 tasks, 2026-01-05 to 2026-03-09 (64 calendar days).');
    for (const scale of ['day', 'week', 'month'] as const) {
      const chart = layoutChart(result, { ...defaults, scale });
      expect(chart.width).toBeLessThanOrEqual(MAX_WIDTH);
      expect(chart.shapes.filter((shape) => shape.kind === 'polygon').length).toBeGreaterThan(2);
    }
  });

  it('shrinks the day width to keep a long plan under the limit', () => {
    const result = plan('A | 2020-01-01 | 3600d');
    expect(layoutChart(result, { ...defaults, scale: 'day' }).width).toBeLessThanOrEqual(MAX_WIDTH);
  });

  it('keeps a tall chart within the area an iPhone canvas allows', () => {
    const lines = Array.from({ length: MAX_TASKS }, (_, index) => `T${index} | 2026-01-01 | 700d`);
    const chart = layoutChart(plan(lines.join('\n')), { ...defaults, scale: 'week' });
    expect(chart.width * chart.height).toBeLessThanOrEqual(4096 * 4096);
  });

  it('writes escaped SVG', () => {
    const result = plan('<b>&"x"</b> | 2026-01-05 | 2d');
    const svg = chartToSvg(layoutChart(result, defaults), 'Plan & <chart>');
    expect(svg).toContain('&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;');
    expect(svg).toContain('<title>Plan &amp; &lt;chart&gt;</title>');
    expect(svg).not.toContain('<b>');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  });

  it('writes a spreadsheet-safe CSV', () => {
    const result = plan('=SUM(A1) | 2026-01-05 | 2d\nShip, finally | | 0 | 1');
    expect(scheduleToCsv(result, false)).toBe(
      'Task,Start,Length,Depends on,End,Milestone\r\n' +
        "'=SUM(A1),2026-01-05,2,,2026-01-06,\r\n" +
        `"Ship, finally",2026-01-07,0,'=SUM(A1),2026-01-07,Yes\r\n`,
    );
  });

  it('round-trips through a spreadsheet paste', () => {
    for (const workdays of [false, true]) {
      const original = planFrom({ ...defaults, workdays });
      const pasted = scheduleToCsv(original, workdays)
        .trim()
        .split('\r\n')
        .map((row) => row.replace(/"([^"]*)"/g, (_, inner: string) => inner.replace(/,/g, '§')))
        .map((row) =>
          row
            .split(',')
            .map((cell) => cell.replace(/§/g, ','))
            .join('\t'),
        )
        .join('\n');
      const again = planFrom({ tasks: pasted, workdays });
      expect(again.tasks.map((task) => [task.start, task.end, task.milestone])).toEqual(
        original.tasks.map((task) => [task.start, task.end, task.milestone]),
      );
      expect(again.warnings).toEqual([]);
    }
  });
});
