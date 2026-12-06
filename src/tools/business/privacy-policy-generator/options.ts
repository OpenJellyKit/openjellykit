import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  orgName: field.text(s.orgName, s.sampleOrg, { maxLength: 120 }),
  website: field.text(s.website, s.sampleWebsite, { maxLength: 200, inputMode: 'url' }),
  contactEmail: field.text(s.contactEmail, s.sampleEmail, { maxLength: 200, inputMode: 'email' }),
  address: field.text(s.address, '', { maxLength: 300, help: s.addressHelp }),
  effectiveDate: field.text(s.effectiveDate, '', { maxLength: 60, help: s.effectiveDateHelp }),
  law: field.select(
    s.law,
    { general: s.lawGeneral, gdpr: s.lawGdpr, ccpa: s.lawCcpa, both: s.lawBoth },
    'gdpr',
  ),
  collectContact: field.toggle(s.collectContact, true),
  collectAccount: field.toggle(s.collectAccount, false),
  collectPayment: field.toggle(s.collectPayment, false),
  collectUsage: field.toggle(s.collectUsage, true),
  collectLocation: field.toggle(s.collectLocation, false),
  collectMarketing: field.toggle(s.collectMarketing, true),
  cookies: field.select(
    s.cookies,
    {
      none: s.cookiesNone,
      essential: s.cookiesEssential,
      analytics: s.cookiesAnalytics,
      advertising: s.cookiesAdvertising,
    },
    'analytics',
  ),
  processorHosting: field.toggle(s.processorHosting, true),
  processorAnalytics: field.toggle(s.processorAnalytics, true),
  processorPayments: field.toggle(s.processorPayments, false),
  processorEmail: field.toggle(s.processorEmail, true),
  namedProcessors: field.text(s.namedProcessors, '', {
    multiline: true,
    maxLength: 2000,
    help: s.namedProcessorsHelp,
  }),
  sellsData: field.toggle(s.sellsData, false),
  internationalTransfers: field.toggle(s.internationalTransfers, true),
  retentionMonths: field.number(s.retentionMonths, 24, {
    min: 0,
    max: 240,
    step: 1,
    unit: s.months,
    help: s.retentionHelp,
  }),
  childrenAge: field.number(s.childrenAge, 16, { min: 13, max: 18, step: 1, unit: s.years }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
