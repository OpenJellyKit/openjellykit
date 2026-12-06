import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gantt-chart-maker',
  category: 'business',
  title: 'Gantt Chart Maker',
  description:
    'Turn a list of tasks with dates, lengths and dependencies into a Gantt chart you can save as PNG, SVG or CSV.',
  intro:
    'Write one task per line with its start date and length, or leave the start empty and name the tasks it follows: the chart works out when each one can begin and draws the bars, milestones and dependency arrows for you. Change a length and everything after it moves.\n\nCount lengths in working days or calendar days, view the plan by day, week or month, and download it as a PNG or JPEG image, an SVG that stays sharp in slides and documents, or a CSV of the worked-out dates for a spreadsheet.',
  keywords: [
    'project timeline',
    'project plan',
    'project schedule',
    'roadmap',
    'timeline chart',
    'task dependencies',
    'milestones',
    'critical path',
    'work plan',
    'bar chart',
  ],
  related: [
    'business/kanban-board',
    'calc/working-days-calculator',
    'calc/add-subtract-days',
    'business/time-tracker',
    'business/meeting-cost-calculator',
  ],
  howItWorks: [
    'Each line is a task: name | start | length or end date | depends on. A length is a number of days, such as 5 or 5d, or of weeks, such as 2w; 0 makes a milestone. Lines that start with # are notes and are skipped.',
    'A task with no start date begins the day after the last of the tasks it depends on ends. Name those tasks, separated by commas, or give their line positions among the tasks as #1, #2.',
    'With working days on, lengths skip Saturdays and Sundays (a week is five days) and a following task starts on the next weekday. Public holidays are not known, so plan around them yourself.',
    'If you fix a start date that falls before a task it depends on has finished, the chart keeps your date and shows a warning instead of moving it.',
  ],
  faq: [
    {
      q: 'Can I paste tasks from a spreadsheet?',
      a: 'Yes. Copy four columns (task, start, length or end, depends on) and paste them: tab-separated rows are read the same way as rows separated by a vertical bar, and a heading row is skipped. The CSV download starts with those four columns, so a plan opened in a spreadsheet can be pasted back. Dates must be written as YYYY-MM-DD.',
    },
    {
      q: 'Does it work out the critical path or level resources?',
      a: 'No. It schedules each task after the ones it depends on (finish-to-start) and draws the result. It does not assign people, balance workloads or highlight the critical path.',
    },
    {
      q: 'How big can a chart be?',
      a: 'Up to 200 tasks over up to about ten years. Wide plans are drawn with narrower days so the image stays within the 4096 pixels phones can handle; use the SVG download for the sharpest result.',
    },
    {
      q: 'Is my plan saved?',
      a: 'No. The tasks stay in this tab only and are gone when you close it, so download the CSV or copy the task list if you want to keep it. Nothing is uploaded.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg', 'image/svg+xml', 'text/csv'] },
  limits: { maxTextBytes: 160 * 1024 },
});
