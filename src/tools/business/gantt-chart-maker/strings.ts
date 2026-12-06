import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const s = defineStrings('business/gantt-chart-maker', {
  tasks: 'Tasks',
  tasksHelp:
    'One task per line: name | start date | length or end date | depends on. Leave the start empty to begin after the tasks it depends on. A length of 0 makes a milestone.',
  sample:
    '# Task | Start | Length or end | Depends on\nDiscovery | 2026-01-05 | 5d |\nRequirements signed off | | 0 | Discovery\nDesign | | 2w | Requirements signed off\nBuild | | 4w | Design\nContent writing | 2026-01-26 | 3w |\nTesting | | 2w | Build, Content writing\nLaunch | | 0 | Testing',
  scale: 'Scale',
  days: 'Days',
  weeks: 'Weeks',
  months: 'Months',
  workdays: 'Count working days only',
  workdaysHelp: 'Lengths skip Saturdays and Sundays, and tasks that follow start on a weekday.',
  shadeWeekends: 'Shade weekends',
  barColor: 'Bar color',
  downloadSvg: 'Download SVG',
  downloadCsv: 'Download CSV',
  alt: (count: number, start: string, end: string) =>
    `Gantt chart of ${pluralize(count, 'task')} from ${start} to ${end}.`,
  altEmpty: 'An empty Gantt chart.',
  enterTasks: 'Add at least one task, one per line.',
  tooManyTasks: (max: number) => `A chart can hold up to ${max} tasks.`,
  noSeparator: (line: number) =>
    `Line ${line} has no columns. Separate them with a vertical bar |, as in: Design | 2026-03-02 | 5d`,
  noName: (line: number) => `Line ${line} has no task name.`,
  nameTooLong: (line: number, max: number) =>
    `The task name on line ${line} is longer than ${max} characters.`,
  duplicateName: (name: string) => `Two tasks are called “${name}”. Give each one its own name.`,
  badStart: (line: number, text: string) =>
    `“${text}” on line ${line} is not a start date. Write dates as YYYY-MM-DD.`,
  badLength: (line: number, text: string) =>
    `“${text}” on line ${line} is not a length or an end date. Write 5d, 2w, 0 for a milestone, or a date as YYYY-MM-DD.`,
  lengthTooLong: (line: number, max: number) =>
    `The task on line ${line} is longer than ${max} days.`,
  endBeforeStart: (name: string) => `“${name}” ends before it starts.`,
  noStart: (name: string) => `“${name}” needs a start date or a task it depends on.`,
  unknownDependency: (name: string, reference: string) =>
    `“${name}” depends on “${reference}”, which is not a task in the list.`,
  selfDependency: (name: string) => `“${name}” cannot depend on itself.`,
  cycle: (names: string) => `These tasks depend on each other in a circle: ${names}.`,
  spanTooLong: (max: number) =>
    `The chart would span more than ${max} days. Split the plan into smaller charts.`,
  startsEarly: (name: string, start: string, after: string) =>
    `“${name}” is set to start on ${start}, before the task it depends on ends on ${after}.`,
  summary: (count: number, start: string, end: string, days: number) =>
    `${pluralize(count, 'task')}, ${start} to ${end} (${pluralize(days, 'calendar day')}).`,
  csvTask: 'Task',
  csvStart: 'Start',
  csvEnd: 'End',
  csvLength: 'Length',
  csvMilestone: 'Milestone',
  csvDependsOn: 'Depends on',
  yes: 'Yes',
  month: (month: number) => MONTHS[month - 1] ?? '',
  monthYear: (month: number, year: number) => `${MONTHS[month - 1] ?? ''} ${year}`,
  shortDate: (month: number, day: number) => `${MONTHS[month - 1] ?? ''} ${day}`,
});
