import {
  formatDate,
  fromDayNumber,
  isoWeekday,
  parseDate,
  toDayNumber,
} from '@/engines/calendar-date';
import { toCsv } from '@/engines/ledger-document';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export const MAX_TASKS = 200;
export const MAX_NAME = 80;
export const MAX_LENGTH_DAYS = 3660;
export const MAX_SPAN_DAYS = 3660;
/** The widest chart drawn: iPhones refuse canvases much larger than 4096 × 4096. */
export const MAX_WIDTH = 4096;
const MAX_AREA = 4096 * 4096;

/** A task as written, before dates are worked out. */
export type TaskDraft = {
  line: number;
  name: string;
  start: number | null;
  /** Length in days (working days with `workdays`), or null when an end date is given. */
  length: number | null;
  end: number | null;
  dependsOn: string[];
};

/** A task with its dates resolved, as day numbers (days since 1970-01-01). */
export type Task = {
  name: string;
  /** First day of the task. For a milestone, the day it marks the start of. */
  start: number;
  /** Last day of the task, inclusive. A milestone ends the day before its start. */
  end: number;
  milestone: boolean;
  /** Indexes of the tasks this one follows. */
  dependsOn: number[];
};

export type Schedule = {
  tasks: Task[];
  /** Warnings that do not stop the chart: a task set to start before its predecessor ends. */
  warnings: string[];
  first: number;
  /** The day after the last task ends (or after the last milestone's day). */
  last: number;
};

const HEADING = /^[^|\t]*[|\t]\s*start\s*[|\t]/i;
const LENGTH = /^(\d+)\s*(d|days?|w|wks?|weeks?)?$/i;

const isWeekend = (day: number) => isoWeekday(fromDayNumber(day)) >= 6;

function nextWorkday(day: number): number {
  let current = day;
  while (isWeekend(current)) current += 1;
  return current;
}

/** The last day of a task of `length` days starting on `start`. */
export function endOf(start: number, length: number, workdays: boolean): number {
  if (length === 0) return start - 1;
  if (!workdays) return start + length - 1;
  let day = nextWorkday(start);
  for (let counted = 1; counted < length; counted += 1) day = nextWorkday(day + 1);
  return day;
}

function splitLine(text: string, line: number): string[] {
  if (text.includes('|')) return text.split('|').map((cell) => cell.trim());
  if (text.includes('\t')) return text.split('\t').map((cell) => cell.trim());
  throw new ToolError(s.noSeparator(line));
}

/** Reads the task list. Blank lines and lines starting with # are skipped. */
export function parseTasks(text: string, workdays: boolean): TaskDraft[] {
  const drafts: TaskDraft[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = (lines[index] ?? '').trim();
    if (raw === '' || raw.startsWith('#')) continue;
    const line = index + 1;
    // A heading row pasted from a spreadsheet, such as the one in the CSV download.
    if (drafts.length === 0 && HEADING.test(raw)) continue;
    if (drafts.length === MAX_TASKS) throw new ToolError(s.tooManyTasks(MAX_TASKS));
    const [name = '', startText = '', lengthText = '', dependsText = ''] = splitLine(raw, line);
    if (name === '') throw new ToolError(s.noName(line));
    if (charCount(name) > MAX_NAME) throw new ToolError(s.nameTooLong(line, MAX_NAME));
    let start: number | null = null;
    if (startText !== '') {
      try {
        start = toDayNumber(parseDate(startText));
      } catch {
        throw new ToolError(s.badStart(line, startText));
      }
    }
    let length: number | null = null;
    let end: number | null = null;
    const match = LENGTH.exec(lengthText);
    if (match) {
      const unit = (match[2] ?? 'd').toLowerCase();
      length = Number(match[1]) * (unit.startsWith('w') ? (workdays ? 5 : 7) : 1);
      if (length > MAX_LENGTH_DAYS) throw new ToolError(s.lengthTooLong(line, MAX_LENGTH_DAYS));
    } else {
      try {
        end = toDayNumber(parseDate(lengthText));
      } catch {
        throw new ToolError(s.badLength(line, lengthText));
      }
    }
    const dependsOn = dependsText
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '');
    drafts.push({ line, name, start, length, end, dependsOn });
  }
  if (drafts.length === 0) throw new ToolError(s.enterTasks);
  return drafts;
}

const key = (name: string) => name.normalize('NFC').toLocaleLowerCase('en-US');

/** Works out every task's dates from its own and its predecessors'. */
export function schedule(drafts: readonly TaskDraft[], workdays: boolean): Schedule {
  const byName = new Map<string, number>();
  drafts.forEach((draft, index) => {
    if (byName.has(key(draft.name))) throw new ToolError(s.duplicateName(draft.name));
    byName.set(key(draft.name), index);
  });
  const links = drafts.map((draft) =>
    draft.dependsOn.map((reference) => {
      // A reference is a name, or the position of a task in the list (#3 or 3).
      const position = /^#?(\d+)$/.exec(reference);
      const found = byName.get(key(reference)) ?? (position ? Number(position[1]) - 1 : undefined);
      if (found === undefined || found < 0 || found >= drafts.length) {
        throw new ToolError(s.unknownDependency(draft.name, reference));
      }
      if (drafts[found] === draft) throw new ToolError(s.selfDependency(draft.name));
      return found;
    }),
  );

  const tasks: (Task | undefined)[] = drafts.map(() => undefined);
  const warnings: string[] = [];
  const state = drafts.map(() => 0); // 0 not visited, 1 in progress, 2 done
  const resolve = (index: number, path: number[]): Task => {
    const done = tasks[index];
    if (done) return done;
    const draft = drafts[index] as TaskDraft;
    if (state[index] === 1) {
      const loop = [...path.slice(path.indexOf(index)), index].map((at) => drafts[at]?.name);
      throw new ToolError(s.cycle(loop.join(' → ')));
    }
    state[index] = 1;
    const predecessors = (links[index] ?? []).map((at) => resolve(at, [...path, index]));
    const after =
      predecessors.length > 0 ? Math.max(...predecessors.map((task) => task.end)) : null;
    let start: number;
    if (draft.start !== null) {
      start = draft.start;
      if (after !== null && start <= after) {
        warnings.push(
          s.startsEarly(
            draft.name,
            formatDate(fromDayNumber(start)),
            formatDate(fromDayNumber(after)),
          ),
        );
      }
    } else if (after !== null) {
      start = workdays ? nextWorkday(after + 1) : after + 1;
    } else {
      throw new ToolError(s.noStart(draft.name));
    }
    let end: number;
    if (draft.length !== null) {
      end = endOf(start, draft.length, workdays);
    } else {
      end = draft.end as number;
      if (end < start) throw new ToolError(s.endBeforeStart(draft.name));
    }
    const task: Task = {
      name: draft.name,
      start,
      end,
      milestone: end < start,
      dependsOn: links[index] ?? [],
    };
    tasks[index] = task;
    state[index] = 2;
    return task;
  };
  const resolved = drafts.map((_, index) => resolve(index, []));
  const first = Math.min(...resolved.map((task) => task.start));
  const last = Math.max(...resolved.map((task) => (task.milestone ? task.start : task.end))) + 1;
  if (last - first > MAX_SPAN_DAYS) throw new ToolError(s.spanTooLong(MAX_SPAN_DAYS));
  return { tasks: resolved, warnings, first, last };
}

export function planFrom(options: Pick<Options, 'tasks' | 'workdays'>): Schedule {
  return schedule(parseTasks(options.tasks, options.workdays), options.workdays);
}

// Layout ------------------------------------------------------------------------------------

export type Shape =
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      radius?: number;
    }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string }
  | { kind: 'path'; points: [number, number][]; stroke: string }
  | { kind: 'polygon'; points: [number, number][]; fill: string }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      fill: string;
      size: number;
      weight?: 'bold';
      anchor?: 'start' | 'middle' | 'end';
    };

export type Chart = { width: number; height: number; shapes: Shape[] };

export const PALETTE = {
  background: '#ffffff',
  ink: '#1f2933',
  soft: '#52606d',
  grid: '#e4e7eb',
  weekend: '#f3f4f6',
  header: '#f8f9fa',
  arrow: '#7b8794',
  milestone: '#1f2933',
};

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const ROW = 30;
const HEADER = 48;
const PAD = 12;
const NAME_SIZE = 13;
/** A generous average glyph width at 13 px, so names never overrun their column. */
const CHAR_WIDTH = 7.4;
const DAY_WIDTH: Record<Options['scale'], number> = { day: 26, week: 9, month: 3 };

function fitName(name: string, room: number): string {
  const characters = [...name];
  const most = Math.max(4, Math.floor(room / CHAR_WIDTH));
  return characters.length <= most ? name : `${characters.slice(0, most - 1).join('')}…`;
}

/** Everything the chart draws, in pixels. The canvas and the SVG both draw from this. */
export function layoutChart(
  plan: Schedule,
  options: Pick<Options, 'scale' | 'shadeWeekends' | 'barColor'>,
): Chart {
  const longest = Math.max(...plan.tasks.map((task) => charCount(task.name)));
  const nameWidth = Math.min(280, Math.max(120, Math.ceil(longest * CHAR_WIDTH)));
  const left = PAD + nameWidth + PAD;
  // Pad the range so the first and last bars do not touch the edges.
  const first = plan.first - (options.scale === 'day' ? 1 : options.scale === 'week' ? 3 : 7);
  const last = plan.last + (options.scale === 'day' ? 1 : options.scale === 'week' ? 3 : 7);
  const days = last - first;
  const height = HEADER + plan.tasks.length * ROW + PAD;
  // iPhones cap a canvas's area, not only its sides, so a tall chart must also be narrower.
  const widest = Math.min(MAX_WIDTH, Math.floor(MAX_AREA / height));
  const dayWidth = Math.min(DAY_WIDTH[options.scale], (widest - left - PAD - 1) / days);
  const width = Math.ceil(left + days * dayWidth + PAD);
  const xOf = (day: number) => left + (day - first) * dayWidth;
  const shapes: Shape[] = [
    { kind: 'rect', x: 0, y: 0, width, height, fill: PALETTE.background },
    {
      kind: 'rect',
      x: left,
      y: 0,
      width: width - left - PAD,
      height: HEADER,
      fill: PALETTE.header,
    },
  ];

  // Weekend shading and the grid.
  for (let day = first; day < last; day += 1) {
    const date = fromDayNumber(day);
    if (options.shadeWeekends && options.scale !== 'month' && isWeekend(day)) {
      shapes.push({
        kind: 'rect',
        x: xOf(day),
        y: HEADER,
        width: dayWidth,
        height: plan.tasks.length * ROW,
        fill: PALETTE.weekend,
      });
    }
    const gridLine =
      options.scale === 'day'
        ? true
        : options.scale === 'week'
          ? isoWeekday(date) === 1
          : date.day === 1;
    if (gridLine) {
      shapes.push({
        kind: 'line',
        x1: xOf(day),
        y1: HEADER / 2,
        x2: xOf(day),
        y2: height - PAD,
        stroke: PALETTE.grid,
      });
    }
  }
  headerLabels(first, last, options.scale, dayWidth, xOf, shapes);
  shapes.push({
    kind: 'line',
    x1: PAD,
    y1: HEADER,
    x2: width - PAD,
    y2: HEADER,
    stroke: PALETTE.grid,
  });

  plan.tasks.forEach((task, row) => {
    const middle = HEADER + row * ROW + ROW / 2;
    shapes.push({
      kind: 'text',
      x: PAD,
      y: middle,
      text: fitName(task.name, nameWidth),
      fill: PALETTE.ink,
      size: NAME_SIZE,
    });
    if (task.milestone) {
      const x = xOf(task.start);
      const r = 7;
      shapes.push({
        kind: 'polygon',
        points: [
          [x, middle - r],
          [x + r, middle],
          [x, middle + r],
          [x - r, middle],
        ],
        fill: PALETTE.milestone,
      });
    } else {
      shapes.push({
        kind: 'rect',
        x: xOf(task.start),
        y: middle - 8,
        width: Math.max(2, (task.end - task.start + 1) * dayWidth),
        height: 16,
        fill: options.barColor,
        radius: 3,
      });
    }
  });

  // Dependency arrows: from the end of each predecessor to the start of the task.
  plan.tasks.forEach((task, row) => {
    for (const from of task.dependsOn) {
      const source = plan.tasks[from];
      if (!source) continue;
      const fromX = source.milestone ? xOf(source.start) + 7 : xOf(source.end + 1);
      const fromY = HEADER + from * ROW + ROW / 2;
      const toX = task.milestone ? xOf(task.start) - 7 : xOf(task.start);
      const toY = HEADER + row * ROW + ROW / 2;
      const elbow = fromX + 6;
      const points: [number, number][] =
        toX - 6 >= elbow
          ? [
              [fromX, fromY],
              [elbow, fromY],
              [elbow, toY],
              [toX - 1, toY],
            ]
          : [
              [fromX, fromY],
              [elbow, fromY],
              [elbow, toY + (toY > fromY ? -ROW / 2 : ROW / 2)],
              [toX - 10, toY + (toY > fromY ? -ROW / 2 : ROW / 2)],
              [toX - 10, toY],
              [toX - 1, toY],
            ];
      shapes.push({ kind: 'path', points, stroke: PALETTE.arrow });
      shapes.push({
        kind: 'polygon',
        points: [
          [toX, toY],
          [toX - 5, toY - 3.5],
          [toX - 5, toY + 3.5],
        ],
        fill: PALETTE.arrow,
      });
    }
  });
  return { width, height, shapes };
}

function headerLabels(
  first: number,
  last: number,
  scale: Options['scale'],
  dayWidth: number,
  xOf: (day: number) => number,
  shapes: Shape[],
): void {
  const top = HEADER / 4 + 1;
  const bottom = (HEADER * 3) / 4;
  const label = (x: number, y: number, text: string, room: number) => {
    if (room < charCount(text) * 6.5) return;
    shapes.push({ kind: 'text', x: x + 4, y, text, fill: PALETTE.soft, size: 11 });
  };
  // Top row: months (years at the month scale); bottom row: days, week starts or months.
  let groupStart = first;
  for (let day = first; day <= last; day += 1) {
    const date = fromDayNumber(day);
    const boundary =
      day === last || (scale === 'month' ? date.month === 1 && date.day === 1 : date.day === 1);
    if (boundary && day > groupStart) {
      const start = fromDayNumber(groupStart);
      const text = scale === 'month' ? String(start.year) : s.monthYear(start.month, start.year);
      label(xOf(groupStart), top, text, (day - groupStart) * dayWidth);
      groupStart = day;
    }
  }
  for (let day = first; day < last; day += 1) {
    const date = fromDayNumber(day);
    if (scale === 'day') {
      label(xOf(day) - 2, bottom, String(date.day), dayWidth + 4);
    } else if (scale === 'week' && isoWeekday(date) === 1) {
      label(xOf(day), bottom, String(date.day), 7 * dayWidth);
    } else if (scale === 'month' && date.day === 1) {
      label(xOf(day), bottom, s.month(date.month), 28 * dayWidth);
    }
  }
}

// Output -----------------------------------------------------------------------------------

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const n = (value: number) => String(Math.round(value * 100) / 100);
const pointList = (points: [number, number][]) =>
  points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');

export function chartToSvg(chart: Chart, title: string): string {
  const body = chart.shapes.map((shape) => {
    switch (shape.kind) {
      case 'rect':
        return code`<rect x="${n(shape.x)}" y="${n(shape.y)}" width="${n(shape.width)}" height="${n(shape.height)}"${shape.radius ? code` rx="${shape.radius}"` : ''} fill="${shape.fill}"/>`;
      case 'line':
        return code`<line x1="${n(shape.x1)}" y1="${n(shape.y1)}" x2="${n(shape.x2)}" y2="${n(shape.y2)}" stroke="${shape.stroke}" stroke-width="1"/>`;
      case 'path':
        return code`<polyline points="${pointList(shape.points)}" fill="none" stroke="${shape.stroke}" stroke-width="1.25"/>`;
      case 'polygon':
        return code`<polygon points="${pointList(shape.points)}" fill="${shape.fill}"/>`;
      case 'text':
        return code`<text x="${n(shape.x)}" y="${n(shape.y)}" font-size="${shape.size}"${shape.weight ? code` font-weight="bold"` : ''}${shape.anchor && shape.anchor !== 'start' ? code` text-anchor="${shape.anchor}"` : ''} dominant-baseline="central" fill="${shape.fill}">${escapeXml(shape.text)}</text>`;
    }
  });
  return code`<svg xmlns="http://www.w3.org/2000/svg" width="${chart.width}" height="${chart.height}" viewBox="0 0 ${chart.width} ${chart.height}" font-family="${escapeXml(FONT_FAMILY)}" role="img"><title>${escapeXml(title)}</title>${body.join('')}</svg>\n`;
}

const iso = (day: number) => formatDate(fromDayNumber(day));

/** Days a task lasts, counted the way its length is written (working or calendar days). */
function lengthOf(task: Task, workdays: boolean): number {
  if (task.milestone) return 0;
  if (!workdays) return task.end - task.start + 1;
  let count = 0;
  for (let day = task.start; day <= task.end; day += 1) if (!isWeekend(day)) count += 1;
  return count;
}

/**
 * The worked-out plan as CSV. Its first four columns are the task list's own, so the rows can be
 * pasted back from a spreadsheet.
 */
export function scheduleToCsv(plan: Schedule, workdays: boolean): string {
  return toCsv([
    [s.csvTask, s.csvStart, s.csvLength, s.csvDependsOn, s.csvEnd, s.csvMilestone],
    ...plan.tasks.map((task) => [
      task.name,
      iso(task.start),
      String(lengthOf(task, workdays)),
      task.dependsOn.map((index) => plan.tasks[index]?.name ?? '').join(', '),
      task.milestone ? iso(task.start) : iso(task.end),
      task.milestone ? s.yes : '',
    ]),
  ]);
}

export function describePlan(plan: Schedule): string {
  return s.summary(plan.tasks.length, iso(plan.first), iso(plan.last - 1), plan.last - plan.first);
}

export function altText(plan: Schedule): string {
  return s.alt(plan.tasks.length, iso(plan.first), iso(plan.last - 1));
}
