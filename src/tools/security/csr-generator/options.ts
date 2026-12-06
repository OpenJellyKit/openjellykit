import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  keyType: field.select(
    s.keyType,
    {
      'rsa-2048': s.rsa2048,
      'rsa-3072': s.rsa3072,
      'rsa-4096': s.rsa4096,
      'ecdsa-p256': s.ecdsaP256,
      'ecdsa-p384': s.ecdsaP384,
      ed25519: s.ed25519,
    },
    'rsa-2048',
    { help: s.keyTypeHelp },
  ),
  commonName: field.text(s.commonName, '', {
    placeholder: s.commonNamePlaceholder,
    maxLength: 300,
    help: s.commonNameHelp,
  }),
  organization: field.text(s.organization, '', {
    placeholder: s.organizationPlaceholder,
    maxLength: 300,
  }),
  organizationalUnit: field.text(s.organizationalUnit, '', {
    placeholder: s.organizationalUnitPlaceholder,
    maxLength: 300,
  }),
  locality: field.text(s.locality, '', { placeholder: s.localityPlaceholder, maxLength: 300 }),
  state: field.text(s.state, '', { placeholder: s.statePlaceholder, maxLength: 300 }),
  country: field.text(s.country, '', {
    placeholder: s.countryPlaceholder,
    maxLength: 2,
    help: s.countryHelp,
  }),
  email: field.text(s.email, '', {
    placeholder: s.emailPlaceholder,
    maxLength: 300,
    inputMode: 'email',
  }),
  sans: field.text(s.sans, '', {
    placeholder: s.sansPlaceholder,
    multiline: true,
    mono: true,
    maxLength: 20000,
    help: s.sansHelp,
  }),
  cnInSans: field.toggle(s.cnInSans, true, { help: s.cnInSansHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
