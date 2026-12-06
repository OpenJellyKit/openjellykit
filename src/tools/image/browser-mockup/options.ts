import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type FrameValue = Readonly<Record<string, unknown>>;
const isWindow = (values: FrameValue) =>
  values.frame === 'browser' || values.frame === 'mac' || values.frame === 'windows';
const isDevice = (values: FrameValue) => values.frame === 'phone' || values.frame === 'laptop';

export const fields = {
  frame: field.select(
    s.frame,
    {
      browser: s.frameBrowser,
      mac: s.frameMac,
      windows: s.frameWindows,
      phone: s.framePhone,
      laptop: s.frameLaptop,
    },
    'browser',
  ),
  theme: field.segmented(s.theme, { light: s.light, dark: s.dark }, 'light', { when: isWindow }),
  address: field.text(s.address, s.defaultAddress, {
    placeholder: s.addressPlaceholder,
    maxLength: 200,
    when: (values) => values.frame === 'browser',
  }),
  title: field.text(s.title, '', {
    placeholder: s.titlePlaceholder,
    maxLength: 120,
    when: (values) => values.frame === 'mac' || values.frame === 'windows',
  }),
  bodyColor: field.color(s.bodyColor, '#1f2328', { when: isDevice }),
  tilt: field.slider(
    s.tilt,
    0,
    { min: 0, max: 30, step: 1, unit: '°' },
    { help: s.tiltHelp, when: (values) => values.frame === 'laptop' },
  ),
  shadow: field.slider(s.shadow, 40, { min: 0, max: 100, step: 1, unit: '%' }),
  padding: field.slider(
    s.padding,
    6,
    { min: 0, max: 25, step: 1, unit: '%' },
    { help: s.paddingHelp },
  ),
  transparent: field.toggle(s.transparent, false),
  background: field.color(s.background, '#e9edf3', { when: (values) => !values.transparent }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
