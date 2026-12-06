import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  firstName: field.text(s.firstName, s.sampleFirst),
  lastName: field.text(s.lastName, s.sampleLast),
  organization: field.text(s.organization, s.sampleOrganization),
  jobTitle: field.text(s.jobTitle, s.sampleTitle),
  mobile: field.text(s.mobile, s.sampleMobile),
  workPhone: field.text(s.workPhone, ''),
  email: field.text(s.email, s.sampleEmail, { inputMode: 'email' }),
  website: field.text(s.website, s.sampleWebsite, { inputMode: 'url' }),
  street: field.text(s.street, ''),
  city: field.text(s.city, ''),
  region: field.text(s.region, ''),
  postalCode: field.text(s.postalCode, ''),
  country: field.text(s.country, ''),
  note: field.text(s.note, '', { multiline: true }),
  errorCorrection: field.select(
    s.errorCorrection,
    { L: s.low, M: s.medium, Q: s.quartile, H: s.high },
    'M',
  ),
  size: field.slider(s.imageSize, 512, { min: 128, max: 2048, step: 32, unit: s.px }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
