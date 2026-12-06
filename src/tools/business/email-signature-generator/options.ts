import { code } from '@/lib/strings';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const LINE = { maxLength: 120 } as const;
const URL_FIELD = { maxLength: 500, inputMode: 'url', placeholder: code`https://` } as const;

export const fields = {
  name: field.text(s.name, s.sampleName, LINE),
  jobTitle: field.text(s.jobTitle, s.sampleTitle, LINE),
  company: field.text(s.company, s.sampleCompany, LINE),
  phone: field.text(s.phone, s.samplePhone, { ...LINE }),
  mobile: field.text(s.mobile, '', { ...LINE }),
  email: field.text(s.email, s.sampleEmail, { ...LINE, inputMode: 'email' }),
  website: field.text(s.website, s.sampleWebsite, { ...LINE, inputMode: 'url' }),
  address: field.text(s.address, '', { maxLength: 200 }),
  photoUrl: field.text(s.photoUrl, '', { ...URL_FIELD, help: s.photoUrlHelp }),
  photoShape: field.segmented(s.photoShape, { circle: s.circle, square: s.square }, 'circle', {
    when: (values) => String(values.photoUrl).trim() !== '',
  }),
  photoSize: field.slider(
    s.photoSize,
    80,
    { min: 40, max: 160, step: 4, unit: s.px },
    { when: (values) => String(values.photoUrl).trim() !== '' },
  ),
  layout: field.segmented(s.layout, { side: s.side, stacked: s.stacked }, 'side', {
    when: (values) => String(values.photoUrl).trim() !== '',
  }),
  linkedin: field.text(s.linkedin, s.sampleLinkedin, URL_FIELD),
  x: field.text(s.x, '', URL_FIELD),
  github: field.text(s.github, '', URL_FIELD),
  instagram: field.text(s.instagram, '', URL_FIELD),
  facebook: field.text(s.facebook, '', URL_FIELD),
  youtube: field.text(s.youtube, '', URL_FIELD),
  socialStyle: field.segmented(s.socialStyle, { badges: s.badges, text: s.textLinks }, 'badges'),
  accent: field.color(s.accent, '#0b6e69'),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif }, 'sans'),
  disclaimer: field.text(s.disclaimer, '', {
    multiline: true,
    maxLength: 600,
    help: s.disclaimerHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
