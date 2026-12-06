import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cron-expression-helper',
  category: 'code',
  title: 'Cron Expression Helper',
  description:
    'Explain a cron expression in plain English and list its next run times in the time zone you choose, with a field-by-field builder.',
  intro:
    'Paste a crontab schedule such as 30 9 * * 1-5 and read what it means (“At 09:30, Monday through Friday”) along with the next runs as dates and times. Pick a time zone to see when a server in another region will fire, with the UTC time beside each run.\n\nBuild an expression one field at a time, or start from a common schedule and adjust it. Standard five-field expressions, six-field ones with seconds first, names such as MON or JAN, L for the last day of the month and shortcuts such as @daily are all understood.',
  keywords: [
    'crontab',
    'cron schedule',
    'cron syntax',
    'cron job',
    'next run',
    'schedule expression',
    'cron explainer',
  ],
  related: [
    'calc/timestamp-converter',
    'code/chmod-calculator',
    'code/git-command-reference',
    'code/regex-tester',
  ],
  howItWorks: [
    'The five fields are minute, hour, day of month, month and day of week. A six-field expression puts seconds first, as Node and some Java schedulers do.',
    'When both day of month and day of week are restricted, the job runs on days that match either one. That is how standard cron behaves, and it surprises many people.',
    'Run times are worked out in the zone you choose, so daylight-saving changes are applied. A time that does not exist on the day the clocks go forward runs an hour later.',
    'Runs within the next five years are listed, up to 50. The explanation and the run times come from two well-tested open-source libraries that load when you first enter an expression.',
  ],
  faq: [
    {
      q: 'Does this support the Quartz scheduler’s seven-field syntax?',
      a: 'No. Quartz adds a year field and uses ? for “no specific value”. Remove the year to check the rest here, and keep in mind that Quartz numbers the days of the week from 1 for Sunday, while standard cron starts at 0.',
    },
    {
      q: 'Which time zone does my server use?',
      a: 'Classic cron uses the server’s own zone, which on many cloud machines is UTC. Kubernetes CronJobs and most hosted schedulers also default to UTC unless you set a zone. Choose UTC here to see what they will do.',
    },
    {
      q: 'Why does my expression show no runs?',
      a: 'Some combinations never happen, such as the 30th of February, or happen so rarely that none fall in the next five years. The tool says so rather than showing an empty list.',
    },
    {
      q: 'Is the expression sent anywhere?',
      a: 'No. It is worked out in your browser. It is kept in the page address so that a link reopens the same schedule.',
    },
  ],
  limits: { maxTextBytes: 4 * 1024 },
});
