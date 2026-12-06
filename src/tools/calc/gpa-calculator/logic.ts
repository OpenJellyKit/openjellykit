import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_COURSES = 200;
export const MAX_CREDITS = 30;

type Scale = Inputs['scale'];

const LETTER_POINTS: Record<string, number> = {
  A: 4,
  'A-': 3.7,
  'B+': 3.3,
  B: 3,
  'B-': 2.7,
  'C+': 2.3,
  C: 2,
  'C-': 1.7,
  'D+': 1.3,
  D: 1,
  'D-': 0.7,
  F: 0,
};

/** Grades that carry no grade points and are left out of the average. */
const NOT_COUNTED = new Set(['P', 'NP', 'S', 'U', 'CR', 'NC', 'W', 'WF', 'WP', 'I', 'AU']);

/** A common US conversion from a percentage to a letter, highest band first. */
const PERCENT_BANDS: readonly [from: number, letter: string][] = [
  [97, 'A+'],
  [93, 'A'],
  [90, 'A-'],
  [87, 'B+'],
  [83, 'B'],
  [80, 'B-'],
  [77, 'C+'],
  [73, 'C'],
  [70, 'C-'],
  [67, 'D+'],
  [63, 'D'],
  [60, 'D-'],
  [0, 'F'],
];

export function scaleTop(scale: Scale): number {
  return scale === 'us43' ? 4.3 : 4;
}

export function letterPoints(letter: string, scale: Scale): number | undefined {
  if (letter === 'A+') return scaleTop(scale);
  return LETTER_POINTS[letter];
}

export function percentToLetter(percent: number): string {
  const band = PERCENT_BANDS.find(([from]) => percent >= from);
  return band?.[1] ?? 'F';
}

export type Course = {
  line: number;
  name: string;
  /** The grade as written, tidied: B+, 87, P. */
  grade: string;
  credits: number;
  /** Undefined for a course left out of the average. */
  points?: number;
  /** Honors, AP or IB weighting added to `points` in the weighted average. */
  bonus: number;
};

const NUMBER = /^\d+(?:\.\d+)?$/;

function weighting(name: string): number {
  if (/(^|[^\p{L}])(AP|IB)([^\p{L}]|$)/u.test(name)) return 1;
  if (/(^|[^\p{L}])(honou?rs|hon|H)([^\p{L}]|$)/iu.test(name)) return 0.5;
  return 0;
}

export function parseCourse(text: string, line: number, scale: Scale): Course {
  const parts = (/[,;\t]/.test(text) ? text.split(/[,;\t]/) : text.split(/\s+/))
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) throw new ToolError(s.lineProblem(line, text), { detail: s.lineHint });
  const creditsText = parts.pop() ?? '';
  const rawGrade = parts.pop() ?? '';
  const name = parts.join(' ');

  if (!NUMBER.test(creditsText) || Number(creditsText) > MAX_CREDITS) {
    throw new ToolError(s.badCredits(line, creditsText));
  }
  const credits = Number(creditsText);
  const grade = rawGrade.toUpperCase().replace(/[−–—]/g, '-');

  let points: number | undefined;
  if (NOT_COUNTED.has(grade)) {
    points = undefined;
  } else if (NUMBER.test(grade)) {
    const value = Number(grade);
    if (scale === 'percent') {
      if (value > 100) throw new ToolError(s.badPercent(line, grade));
      points = letterPoints(percentToLetter(value), scale);
    } else {
      const top = scaleTop(scale);
      if (value > top) throw new ToolError(s.badPoints(line, grade, formatFixed(top, 1)));
      points = value;
    }
  } else {
    points = letterPoints(grade, scale);
    if (points === undefined) {
      throw new ToolError(s.badGrade(line, rawGrade), { detail: s.badGradeHint });
    }
  }
  const bonus = points !== undefined && points > 0 ? weighting(name) : 0;
  return { line, name, grade, credits, points, bonus };
}

export function parseCourses(text: string, scale: Scale): Course[] {
  const courses: Course[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    if (courses.length >= MAX_COURSES) throw new ToolError(s.tooManyCourses(MAX_COURSES));
    courses.push(parseCourse(trimmed, index + 1, scale));
  });
  if (courses.length === 0) throw new ToolError(s.enterCourses);
  return courses;
}

export type Gpa = {
  courses: Course[];
  credits: number;
  qualityPoints: number;
  gpa: number;
  weightedGpa: number;
  /** Undefined without prior credits. */
  cumulative?: { gpa: number; credits: number };
};

export function gpa(inputs: Inputs): Gpa {
  const courses = parseCourses(inputs.courses, inputs.scale);
  const graded = courses.filter((course) => course.points !== undefined && course.credits > 0);
  const credits = graded.reduce((sum, course) => sum + course.credits, 0);
  if (credits === 0) throw new ToolError(s.noCredits);
  const qualityPoints = graded.reduce((sum, c) => sum + (c.points ?? 0) * c.credits, 0);
  const weightedPoints = graded.reduce(
    (sum, c) => sum + ((c.points ?? 0) + c.bonus) * c.credits,
    0,
  );
  const result: Gpa = {
    courses,
    credits,
    qualityPoints,
    gpa: qualityPoints / credits,
    weightedGpa: weightedPoints / credits,
  };

  const priorGpa = inputs.priorGpa;
  const priorCredits = inputs.priorCredits;
  if (
    !Number.isFinite(priorGpa) ||
    !Number.isFinite(priorCredits) ||
    priorGpa < 0 ||
    priorGpa > 5 ||
    priorCredits < 0 ||
    priorCredits > 10_000
  ) {
    throw new ToolError(s.priorRange);
  }
  if (priorCredits > 0) {
    const current = inputs.weighted ? weightedPoints : qualityPoints;
    const total = priorCredits + credits;
    result.cumulative = { gpa: (priorGpa * priorCredits + current) / total, credits: total };
  }
  return result;
}

const twoPlaces = (value: number) => formatFixed(value, 2);

export function calculate(inputs: Inputs): Readout {
  const result = gpa(inputs);
  const headline = inputs.weighted ? result.weightedGpa : result.gpa;
  const credits = formatNumber(result.credits, 2);

  const stats = [
    {
      label: inputs.weighted ? s.weightedGpa : s.gpa,
      value: twoPlaces(headline),
      hint: s.exact(formatFixed(headline, 3)),
    },
  ];
  if (inputs.weighted) {
    stats.push({
      label: s.unweighted,
      value: twoPlaces(result.gpa),
      hint: s.exact(formatFixed(result.gpa, 3)),
    });
  }
  if (result.cumulative) {
    stats.push({
      label: s.cumulative,
      value: twoPlaces(result.cumulative.gpa),
      hint: s.cumulativeHint(formatNumber(result.cumulative.credits, 2)),
    });
  }
  stats.push(
    { label: s.credits, value: credits, hint: '' },
    { label: s.qualityPoints, value: formatNumber(headline * result.credits, 2), hint: '' },
  );

  const sections: ReadoutSection[] = [
    { kind: 'stats', stats: stats.map(({ hint, ...rest }) => (hint ? { ...rest, hint } : rest)) },
    {
      kind: 'table',
      title: s.tableTitle,
      columns: [s.columnCourse, s.columnGrade, s.columnCredits, s.columnPoints, s.columnQuality],
      numeric: [2, 3, 4],
      rows: result.courses.map((course) => {
        const counted = course.points !== undefined && course.credits > 0;
        const points = course.points ?? 0;
        const shownPoints =
          course.points === undefined
            ? s.notCounted
            : inputs.weighted && course.bonus > 0
              ? s.withBonus(formatFixed(points, 1), formatFixed(course.bonus, 1))
              : formatFixed(points, 1);
        const earned = (points + (inputs.weighted ? course.bonus : 0)) * course.credits;
        return [
          course.name || s.courseNumber(course.line),
          course.grade,
          formatNumber(course.credits, 2),
          shownPoints,
          counted ? formatNumber(earned, 2) : s.notCounted,
        ];
      }),
    },
  ];
  if (inputs.scale === 'percent')
    sections.push({ kind: 'note', tone: 'info', text: s.percentNote });
  if (result.courses.some((course) => course.points === undefined)) {
    sections.push({ kind: 'note', tone: 'info', text: s.passNote });
  }
  return {
    summary: { tone: 'ok', text: s.summary(twoPlaces(headline), credits) },
    sections,
  };
}
