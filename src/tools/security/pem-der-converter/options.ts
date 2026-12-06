import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

export const fields = {
  label: field.select(
    s.pemLabel,
    {
      auto: s.automatic,
      certificate: code`CERTIFICATE`,
      csr: code`CERTIFICATE REQUEST`,
      crl: code`X509 CRL`,
      'public-key': code`PUBLIC KEY`,
      'private-key': code`PRIVATE KEY`,
      'encrypted-private-key': code`ENCRYPTED PRIVATE KEY`,
      'rsa-private-key': code`RSA PRIVATE KEY`,
      'rsa-public-key': code`RSA PUBLIC KEY`,
      'ec-private-key': code`EC PRIVATE KEY`,
      pkcs7: code`PKCS7`,
    },
    'auto',
    { help: s.pemLabelHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
