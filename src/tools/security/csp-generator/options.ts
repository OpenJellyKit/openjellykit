import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const building = (values: Record<string, FieldValue>) => values.mode === 'build';

export const fields = {
  mode: field.segmented(s.mode, { build: s.build, check: s.check }, 'build'),
  policy: field.text(s.policyToCheck, '', {
    multiline: true,
    mono: true,
    maxLength: 20_000,
    placeholder: s.policyPlaceholder,
    help: s.policyHelp,
    when: (values) => values.mode === 'check',
  }),
  defaultSrc: field.select(s.defaultSrc, { self: s.self, none: s.none }, 'self', {
    when: building,
  }),
  scriptSelf: field.toggle(s.scripts, true, { when: building }),
  scriptNonce: field.toggle(s.scriptsNonce, false, { help: s.scriptsNonceHelp, when: building }),
  scriptInline: field.toggle(s.scriptsInline, false, { when: building }),
  scriptEval: field.toggle(s.scriptsEval, false, { when: building }),
  scriptHosts: field.text(s.scriptHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  styleSelf: field.toggle(s.styles, true, { when: building }),
  styleInline: field.toggle(s.stylesInline, false, { when: building }),
  styleHosts: field.text(s.styleHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  imgSelf: field.toggle(s.images, true, { when: building }),
  imgData: field.toggle(s.imagesData, true, { when: building }),
  imgHosts: field.text(s.imageHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  fontSelf: field.toggle(s.fonts, true, { when: building }),
  fontData: field.toggle(s.fontsData, false, { when: building }),
  fontHosts: field.text(s.fontHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  connectSelf: field.toggle(s.connect, true, { when: building }),
  connectHosts: field.text(s.connectHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  frameHosts: field.text(s.frameHosts, '', {
    mono: true,
    placeholder: s.hostsPlaceholder,
    when: building,
  }),
  objectNone: field.toggle(s.objectNone, true, { when: building }),
  baseUri: field.select(s.baseUri, { self: s.self, none: s.none, omit: s.leaveOut }, 'self', {
    when: building,
  }),
  formAction: field.select(s.formAction, { self: s.self, none: s.none, omit: s.leaveOut }, 'self', {
    when: building,
  }),
  frameAncestors: field.select(
    s.frameAncestors,
    { none: s.none, self: s.self, omit: s.anyone },
    'none',
    { when: building },
  ),
  upgrade: field.toggle(s.upgrade, true, { when: building }),
  reportUri: field.text(s.reportUri, '', {
    mono: true,
    placeholder: s.reportPlaceholder,
    when: building,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
