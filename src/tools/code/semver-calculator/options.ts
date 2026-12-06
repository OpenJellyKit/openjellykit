import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const when = (...modes: string[]) => ({
  when: (values: Record<string, FieldValue>) => modes.includes(String(values.mode)),
});

const VERSION = { mono: true, maxLength: 256 } as const;

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  mode: field.segmented(
    s.task,
    { compare: s.compare, bump: s.bump, range: s.range, parse: s.parse },
    'compare',
  ),
  first: field.text(s.firstVersion, '2.4.0-beta.3', { ...VERSION, ...when('compare') }),
  second: field.text(s.secondVersion, '2.4.0', { ...VERSION, ...when('compare') }),
  bumpVersion: field.text(s.version, '1.9.4', { ...VERSION, ...when('bump') }),
  release: field.select(
    s.releaseType,
    {
      major: s.major,
      minor: s.minor,
      patch: s.patch,
      premajor: s.premajor,
      preminor: s.preminor,
      prepatch: s.prepatch,
      prerelease: s.prerelease,
    },
    'minor',
    when('bump'),
  ),
  preid: field.text(s.preid, '', {
    mono: true,
    maxLength: 64,
    placeholder: s.preidPlaceholder,
    help: s.preidHelp,
    ...when('bump'),
  }),
  range: field.text(s.rangeLabel, '^2.3.0 || >=3.1 <3.4', {
    mono: true,
    maxLength: 2048,
    help: s.rangeHelp,
    ...when('range'),
  }),
  versions: field.text(s.versionsToTest, '2.2.9\n2.3.0\n2.9.1\n3.0.0\n3.2.0-rc.1\n3.3.5\n3.4.0', {
    mono: true,
    multiline: true,
    maxLength: 50_000,
    help: s.versionsHelp,
    ...when('range'),
  }),
  parseVersion: field.text(s.version, 'v3.0.0-rc.2+build.20261204', {
    ...VERSION,
    ...when('parse'),
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
