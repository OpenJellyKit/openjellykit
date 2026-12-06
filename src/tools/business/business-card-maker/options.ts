import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const LINE = { maxLength: 100 } as const;

export const fields = {
  side: field.segmented(s.side, { front: s.front, back: s.back }, 'front'),
  name: field.text(s.name, s.sampleName, LINE),
  jobTitle: field.text(s.jobTitle, s.sampleTitle, LINE),
  company: field.text(s.company, s.sampleCompany, LINE),
  phone: field.text(s.phone, s.samplePhone, LINE),
  email: field.text(s.email, s.sampleEmail, { ...LINE, inputMode: 'email' }),
  website: field.text(s.website, s.sampleWebsite, { ...LINE, inputMode: 'url' }),
  address: field.text(s.address, '', LINE),
  tagline: field.text(s.tagline, s.sampleTagline, LINE),
  frontLayout: field.segmented(
    s.frontLayout,
    { left: s.layoutLeft, center: s.layoutCenter },
    'left',
  ),
  backStyle: field.select(
    s.backStyle,
    { logo: s.backLogo, qr: s.backQr, none: s.backNone },
    'logo',
  ),
  qrTarget: field.segmented(s.qrTarget, { website: s.qrWebsite, email: s.qrEmail }, 'website', {
    when: (values) => values.backStyle === 'qr',
  }),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif }, 'sans'),
  background: field.color(s.background, '#ffffff'),
  textColor: field.color(s.textColor, '#1f2933'),
  accent: field.color(s.accent, '#1d4e89'),
  cardSize: field.select(
    s.cardSize,
    { us: s.sizeUs, eu: s.sizeEu, jp: s.sizeJp, au: s.sizeAu },
    'us',
  ),
  orientation: field.segmented(
    s.orientation,
    { landscape: s.landscape, portrait: s.portrait },
    'landscape',
  ),
  bleed: field.segmented(
    s.bleed,
    { none: s.bleedNone, mm3: s.bleed3mm, eighth: s.bleedEighth },
    'eighth',
    { help: s.bleedHelp },
  ),
  cropMarks: field.toggle(s.cropMarks, true),
  guides: field.toggle(s.guides, true, { help: s.guidesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
