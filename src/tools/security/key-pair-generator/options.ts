import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_COMMENT } from './limits';
import { s } from './strings';

export const fields = {
  algorithm: field.select(
    s.algorithm,
    {
      ed25519: s.ed25519,
      'ecdsa-p256': s.ecdsaP256,
      'ecdsa-p384': s.ecdsaP384,
      'rsa-2048': s.rsa2048,
      'rsa-3072': s.rsa3072,
      'rsa-4096': s.rsa4096,
    },
    'ecdsa-p256',
  ),
  format: field.segmented(s.format, { pem: s.pem, openssh: s.openssh, jwk: s.jwk }, 'pem'),
  comment: field.text(s.comment, '', {
    placeholder: s.commentPlaceholder,
    maxLength: MAX_COMMENT,
    help: s.commentHelp,
    when: (values) => values.format === 'openssh',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
