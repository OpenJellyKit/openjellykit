import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  group: field.select(
    s.group,
    {
      all: s.allTasks,
      start: s.gStart,
      config: s.gConfig,
      save: s.gSave,
      history: s.gHistory,
      branch: s.gBranch,
      remote: s.gRemote,
      undo: s.gUndo,
      stash: s.gStash,
      tag: s.gTag,
    },
    'all',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
