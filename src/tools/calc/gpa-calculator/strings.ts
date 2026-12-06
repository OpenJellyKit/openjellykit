import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/gpa-calculator', {
  formTitle: 'Your courses',
  resultTitle: 'Grade point average',
  courses: 'Courses, one per line',
  coursesHelp:
    'Course name, grade and credits, separated by commas: Biology, B+, 4. The name may be left out.',
  coursesPlaceholder: 'Biology, B+, 4',
  sampleCourses:
    'English Literature, A-, 3\nCalculus, B+, 4\nAP Biology, A, 4\nWorld History, B, 3\nSpanish II, A, 3\nStudio Art, P, 1',
  scale: 'Grade scale',
  scaleUs4: '4.0 scale (A+ counts 4.0)',
  scaleUs43: '4.3 scale (A+ counts 4.3)',
  scalePercent: 'Percentages, converted to 4.0',
  weighted: 'Add honors, AP and IB weighting',
  weightedHelp:
    'Courses with Honors in the name add 0.5 point, AP or IB add 1.0. An F gets no extra point.',
  priorGpa: 'GPA so far (optional)',
  priorGpaHelp: 'For a cumulative GPA, enter your GPA to date and the credits behind it.',
  priorCredits: 'Credits so far',
  enterCourses: 'Enter at least one course.',
  tooManyCourses: (max: number) => `Enter at most ${max} courses.`,
  lineProblem: (line: number, text: string) => `Line ${line}: “${text}” needs a grade and credits.`,
  lineHint: 'Write the course name, the grade and the credits: Biology, B+, 4.',
  badGrade: (line: number, grade: string) => `Line ${line}: “${grade}” is not a grade.`,
  badGradeHint: 'Use a letter from A+ to F, P or W for courses that do not count, or a number.',
  badPoints: (line: number, grade: string, max: string) =>
    `Line ${line}: ${grade} is more than the scale’s top of ${max} points.`,
  badPercent: (line: number, grade: string) =>
    `Line ${line}: ${grade} is not a percentage from 0 to 100.`,
  badCredits: (line: number, credits: string) =>
    `Line ${line}: “${credits}” is not a number of credits from 0 to 30.`,
  noCredits: 'None of the courses carries graded credits, so there is no GPA to work out.',
  priorRange: 'The GPA so far must be from 0 to 5, and the credits so far from 0 to 10,000.',
  summary: (gpa: string, credits: string) => `GPA ${gpa} over ${credits} graded credits.`,
  gpa: 'GPA',
  unweighted: 'Unweighted GPA',
  weightedGpa: 'Weighted GPA',
  cumulative: 'Cumulative GPA',
  cumulativeHint: (credits: string) => `Over ${credits} credits in all`,
  exact: (value: string) => `${value} before rounding`,
  credits: 'Graded credits',
  qualityPoints: 'Quality points',
  tableTitle: 'Each course',
  columnCourse: 'Course',
  columnGrade: 'Grade',
  columnCredits: 'Credits',
  columnPoints: 'Points',
  columnQuality: 'Quality points',
  courseNumber: (n: number) => `Course ${n}`,
  notCounted: 'Not counted',
  withBonus: (points: string, bonus: string) => `${points} (+${bonus})`,
  percentNote:
    'Percentages are converted with a common US scale: 93 and above is an A, 90 an A−, 87 a B+, and so on down to below 60 for an F. Schools differ, so check yours.',
  passNote:
    'Pass/fail, credit-only, withdrawn, incomplete and audited courses (P, NP, S, U, CR, NC, W, WP, WF, I, AU) are left out. Some schools count a WF as an F; if yours does, enter F instead.',
});
