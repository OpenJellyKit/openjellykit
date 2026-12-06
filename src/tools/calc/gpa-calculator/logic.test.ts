import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, gpa, MAX_COURSES, parseCourse, percentToLetter } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const run = (courses: string, extra: Partial<Inputs> = {}) => gpa({ ...base, courses, ...extra });

describe('parseCourse', () => {
  it('reads comma, tab and space separated lines', () => {
    expect(parseCourse('Biology, B+, 4', 1, 'us4')).toMatchObject({
      name: 'Biology',
      grade: 'B+',
      credits: 4,
      points: 3.3,
    });
    expect(parseCourse('Organic Chemistry\ta-\t3.5', 1, 'us4')).toMatchObject({
      name: 'Organic Chemistry',
      points: 3.7,
      credits: 3.5,
    });
    expect(parseCourse('Physics C 4', 1, 'us4')).toMatchObject({ name: 'Physics', points: 2 });
    expect(parseCourse('B− 3', 1, 'us4')).toMatchObject({ name: '', points: 2.7 });
    expect(parseCourse('Français, A, 3', 1, 'us4').name).toBe('Français');
  });

  it('scores A+ by the scale chosen', () => {
    expect(parseCourse('A+ 3', 1, 'us4').points).toBe(4);
    expect(parseCourse('A+ 3', 1, 'us43').points).toBe(4.3);
  });

  it('takes numbers as grade points, or as percentages on the percent scale', () => {
    expect(parseCourse('3.85 3', 1, 'us4').points).toBe(3.85);
    expect(parseCourse('88 3', 1, 'percent').points).toBe(3.3);
    expect(parseCourse('B 3', 1, 'percent').points).toBe(3);
  });

  it('leaves pass and withdrawn courses out', () => {
    expect(parseCourse('Studio Art, P, 1', 1, 'us4').points).toBeUndefined();
    expect(parseCourse('Studio Art, w, 1', 1, 'us4').points).toBeUndefined();
  });

  it('weights honors, AP and IB courses, but not an F', () => {
    expect(parseCourse('AP Biology, A, 4', 1, 'us4').bonus).toBe(1);
    expect(parseCourse('IB History, B, 4', 1, 'us4').bonus).toBe(1);
    expect(parseCourse('Honors English, B, 4', 1, 'us4').bonus).toBe(0.5);
    expect(parseCourse('Chemistry (H), B, 4', 1, 'us4').bonus).toBe(0.5);
    expect(parseCourse('Chapter Studies, B, 4', 1, 'us4').bonus).toBe(0);
    expect(parseCourse('AP Calculus, F, 4', 1, 'us4').bonus).toBe(0);
  });

  it('says which line is wrong and why', () => {
    expect(() => parseCourse('Biology', 2, 'us4')).toThrow(
      'Line 2: “Biology” needs a grade and credits.',
    );
    expect(() => parseCourse('Biology, E, 3', 3, 'us4')).toThrow('Line 3: “E” is not a grade.');
    expect(() => parseCourse('Biology, B, three', 4, 'us4')).toThrow(
      'Line 4: “three” is not a number of credits from 0 to 30.',
    );
    expect(() => parseCourse('Biology, B, 31', 4, 'us4')).toThrow('from 0 to 30');
    expect(() => parseCourse('Biology, B, -3', 4, 'us4')).toThrow('from 0 to 30');
    expect(() => parseCourse('Biology, 4.5, 3', 5, 'us4')).toThrow(
      'Line 5: 4.5 is more than the scale’s top of 4.0 points.',
    );
    expect(() => parseCourse('Biology, 101, 3', 6, 'percent')).toThrow(
      'Line 6: 101 is not a percentage from 0 to 100.',
    );
  });
});

describe('percentToLetter', () => {
  it('uses the band boundaries', () => {
    expect([100, 97, 96.9, 93, 90, 89.5, 60, 59.9, 0].map(percentToLetter)).toEqual([
      'A+',
      'A+',
      'A',
      'A',
      'A-',
      'B+',
      'D-',
      'F',
      'F',
    ]);
  });
});

describe('gpa', () => {
  it('averages the sample by credit', () => {
    const result = gpa(base);
    // (3.7×3 + 3.3×4 + 4×4 + 3×3 + 4×3) / 17; the pass course is left out.
    expect(result.credits).toBe(17);
    expect(result.qualityPoints).toBeCloseTo(61.3, 10);
    expect(result.gpa).toBeCloseTo(61.3 / 17, 10);
    expect(result.weightedGpa).toBeCloseTo(65.3 / 17, 10);
  });

  it('works out a cumulative GPA from earlier terms', () => {
    const result = run('A 3\nB 3', { priorGpa: 3, priorCredits: 30 });
    expect(result.gpa).toBe(3.5);
    expect(result.cumulative).toEqual({ gpa: (90 + 21) / 36, credits: 36 });
  });

  it('skips blank and comment lines and zero-credit courses', () => {
    expect(run('\n# fall\nA 3\nF 0\n').gpa).toBe(4);
  });

  it('refuses input with nothing to average', () => {
    expect(() => run('')).toThrow('Enter at least one course.');
    expect(() => run('P 3\nW 3')).toThrow('None of the courses carries graded credits');
    expect(() => run('A 3', { priorGpa: 6, priorCredits: 3 })).toThrow('The GPA so far');
    const many = Array.from({ length: MAX_COURSES + 1 }, () => 'A 3').join('\n');
    expect(() => run(many)).toThrow(`Enter at most ${MAX_COURSES} courses.`);
  });

  it('treats a course named __proto__ as a name', () => {
    expect(run('__proto__, A, 3').courses[0]?.name).toBe('__proto__');
  });
});

describe('calculate', () => {
  it('leads with the GPA to two places', () => {
    const readout = calculate(base);
    expect(readout.summary?.text).toBe('GPA 3.61 over 17 graded credits.');
  });

  it('leads with the weighted GPA when weighting is on, and shows the bonus', () => {
    const readout = calculate({ ...base, weighted: true });
    expect(readout.summary?.text).toBe('GPA 3.84 over 17 graded credits.');
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows[2]).toEqual([
      'AP Biology',
      'A',
      '4',
      '4.0 (+1.0)',
      '20',
    ]);
    expect(table?.kind === 'table' && table.rows[5]?.[4]).toBe('Not counted');
  });

  it('names every grade it leaves out, so a WF is never dropped without saying so', () => {
    for (const code of ['WF', 'WP', 'AU']) {
      const readout = calculate({ ...base, courses: `Biology, A, 4\nChemistry, ${code}, 3` });
      expect(readout.summary?.text).toBe('GPA 4.00 over 4 graded credits.');
      const note = readout.sections.find(
        (section) => section.kind === 'note' && section.text.includes(code),
      );
      expect(note, code).toBeDefined();
    }
  });
});
