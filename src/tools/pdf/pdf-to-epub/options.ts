import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  chapters: field.select(
    s.chapters,
    {
      auto: s.chaptersAuto,
      bookmarks: s.chaptersBookmarks,
      headings: s.chaptersHeadings,
      pages: s.chaptersPages,
    },
    'auto',
    { help: s.chaptersHelp },
  ),
  pagesPerChapter: field.number(s.pagesPerChapter, 10, {
    min: 1,
    max: 100,
    step: 1,
    when: (v) => v.chapters === 'auto' || v.chapters === 'pages',
  }),
  dropRunning: field.toggle(s.dropRunning, true, { help: s.dropRunningHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
