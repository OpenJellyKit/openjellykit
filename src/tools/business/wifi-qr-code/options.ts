import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  ssid: field.text(s.networkName, s.sampleNetwork, { placeholder: s.networkPlaceholder }),
  security: field.select(s.security, { WPA: s.wpa, WEP: s.wep, nopass: s.none }, 'WPA'),
  password: field.text(s.password, s.samplePassword, {
    placeholder: s.passwordPlaceholder,
    mono: true,
    when: (values) => values.security !== 'nopass',
  }),
  hidden: field.toggle(s.hidden, false, { help: s.hiddenHelp }),
  layout: field.segmented(s.layout, { card: s.card, code: s.codeOnly }, 'card'),
  showPassword: field.toggle(s.showPassword, true, {
    help: s.showPasswordHelp,
    when: (values) => values.layout === 'card' && values.security !== 'nopass',
  }),
  errorCorrection: field.select(
    s.errorCorrection,
    { L: s.low, M: s.medium, Q: s.quartile, H: s.high },
    'M',
  ),
  size: field.slider(
    s.imageSize,
    512,
    { min: 128, max: 2048, step: 32, unit: s.px },
    { when: (values) => values.layout === 'code' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
