import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  name: field.text(s.name, s.sampleName, { maxLength: 100 }),
  description: field.text(s.description, s.sampleDescription, {
    multiline: true,
    maxLength: 4000,
    help: s.descriptionHelp,
  }),
  features: field.text(s.features, s.sampleFeatures, {
    multiline: true,
    maxLength: 4000,
    help: s.featuresHelp,
  }),
  install: field.text(s.install, s.sampleInstall, {
    multiline: true,
    mono: true,
    maxLength: 4000,
    help: s.installHelp,
  }),
  usage: field.text(s.usage, s.sampleUsage, {
    multiline: true,
    mono: true,
    maxLength: 10_000,
    help: s.usageHelp,
  }),
  usageLanguage: field.select(
    s.usageLanguage,
    {
      javascript: s.javascript,
      typescript: s.typescript,
      python: s.python,
      bash: s.shell,
      go: s.go,
      rust: s.rust,
      java: s.java,
      text: s.plainText,
    },
    'javascript',
  ),
  license: field.select(
    s.license,
    {
      mit: s.mit,
      apache: s.apache,
      gpl3: s.gpl3,
      lgpl3: s.lgpl3,
      agpl3: s.agpl3,
      bsd2: s.bsd2,
      bsd3: s.bsd3,
      mpl2: s.mpl2,
      isc: s.isc,
      unlicense: s.unlicense,
      none: s.noLicense,
    },
    'mit',
  ),
  author: field.text(s.author, s.sampleAuthor, {
    maxLength: 200,
    when: (values) => values.license !== 'none',
  }),
  licenseBadge: field.toggle(s.licenseBadge, true, {
    when: (values) => values.license !== 'none',
  }),
  npmBadge: field.toggle(s.npmBadge, false, { help: s.npmBadgeHelp }),
  toc: field.toggle(s.toc, false),
  contributing: field.toggle(s.contributing, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
