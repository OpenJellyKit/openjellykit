import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/youtube-chapters-formatter', {
  inputLabel: 'Timestamps and titles',
  inputPlaceholder: 'One chapter per line, for example\n0:00 Welcome\n1:24 Unboxing',
  outputLabel: 'Chapters for the description',

  timeStyle: 'Time style',
  styleShort: '1:05',
  styleUniform: 'Same width',
  stylePadded: '01:05',
  timeStyleHelp:
    'Same width writes every time with hours once the video passes an hour, so the list lines up.',
  separator: 'Between time and title',
  sepSpace: 'Space',
  sepDash: 'Hyphen',
  sepEnDash: 'Dash',
  sepPipe: 'Bar',
  sort: 'Sort by time',
  addIntro: 'Start with 0:00',
  addIntroHelp: 'Adds a first chapter at 0:00 when your list starts later.',
  introTitle: 'Title of the added first chapter',
  defaultIntroTitle: 'Intro',
  videoLength: 'Video length (optional)',
  videoLengthPlaceholder: '12:34',
  videoLengthHelp: 'Lets the tool check the last chapter and any time past the end.',
  minSeconds: 'Shortest chapter',
  secondsUnit: 's',

  sample:
    'Welcome and what we will build - 0:00\n[0:42] The parts you need\n3:15 – Wiring the sensor\n7:05 | Writing the first sketch\n12:48 Testing on the bench\n15:30 What to try next',

  noChapters:
    'No timestamps found. Write one chapter per line with a time such as 0:00, 4:05 or 1:02:30.',
  badTime: (line: number, time: string) =>
    `Line ${line}: “${time}” is not a valid time. Minutes and seconds go up to 59.`,
  badLength: (text: string) =>
    `“${text}” is not a video length. Write it as minutes and seconds, such as 12:34, or 1:02:30.`,
  tooMany: (max: number) => `That is more than ${max} chapters. Split the list before formatting.`,

  ready: (count: number) => `${pluralize(count, 'chapter')}, ready to paste into the description.`,
  fewerThanThree: (count: number) =>
    `YouTube shows chapters only when there are at least three; this list has ${count}.`,
  notFromZero: (time: string) =>
    `The first chapter starts at ${time}. YouTube needs the first one at 0:00; switch on “Start with 0:00” or add it.`,
  tooShort: (time: string, seconds: number, min: number) =>
    `The chapter at ${time} lasts ${seconds} s; chapters need at least ${min} s.`,
  duplicate: (time: string) => `Two chapters start at ${time}. Keep only one.`,
  outOfOrder: (time: string) =>
    `The chapter at ${time} comes before the line above it. Switch on sorting or reorder the list.`,
  pastEnd: (time: string, length: string) =>
    `The chapter at ${time} starts at or after the end of the video (${length}).`,
  noTitle: (time: string) => `The chapter at ${time} has no title.`,
  skipped: (count: number) => `${pluralize(count, 'line')} without a time left out.`,
});
