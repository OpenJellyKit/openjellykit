import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const pageOnly = { when: (values: Record<string, unknown>) => values.scope === 'page' };

export const fields = {
  scope: field.segmented(s.scope, { page: s.scopePage, fragment: s.scopeFragment }, 'page', {
    help: s.scopeHelp,
  }),
  doctypeFirst: field.toggle(s.ruleDoctypeFirst, true, pageOnly),
  titleRequire: field.toggle(s.ruleTitleRequire, true, pageOnly),
  htmlLangRequire: field.toggle(s.ruleHtmlLangRequire, true, pageOnly),
  metaCharsetRequire: field.toggle(s.ruleMetaCharsetRequire, true, pageOnly),
  tagPair: field.toggle(s.ruleTagPair, true),
  idUnique: field.toggle(s.ruleIdUnique, true),
  attrNoDuplication: field.toggle(s.ruleAttrNoDuplication, true),
  altRequire: field.toggle(s.ruleAltRequire, true),
  srcNotEmpty: field.toggle(s.ruleSrcNotEmpty, true),
  specCharEscape: field.toggle(s.ruleSpecCharEscape, true),
  tagNoObsolete: field.toggle(s.ruleTagNoObsolete, true),
  frameTitleRequire: field.toggle(s.ruleFrameTitleRequire, true),
  inputRequiresLabel: field.toggle(s.ruleInputRequiresLabel, false, {
    help: s.ruleInputRequiresLabelHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
