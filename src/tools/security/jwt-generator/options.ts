import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const SAMPLE_PAYLOAD = JSON.stringify(
  { sub: s.sampleSubject, name: s.sampleName, role: s.sampleRole },
  null,
  2,
);

export const MAX_PAYLOAD_CHARS = 64 * 1024;

const isHmac = (alg: unknown) => typeof alg === 'string' && alg.startsWith('HS');

export const fields = {
  alg: field.select(
    s.algorithm,
    {
      HS256: s.hs256,
      HS384: s.hs384,
      HS512: s.hs512,
      RS256: s.rs256,
      PS256: s.ps256,
      ES256: s.es256,
      EdDSA: s.eddsa,
    },
    'HS256',
  ),
  payload: field.text(s.payload, SAMPLE_PAYLOAD, {
    multiline: true,
    mono: true,
    maxLength: MAX_PAYLOAD_CHARS,
  }),
  issuedAt: field.toggle(s.issuedAt, true),
  expiresIn: field.number(s.expiresIn, 60, {
    min: 0,
    max: 525_600,
    step: 1,
    unit: s.minutes,
    help: s.expiresHelp,
  }),
  kid: field.text(s.keyId, '', { placeholder: s.keyIdPlaceholder, maxLength: 200, mono: true }),
  keySource: field.segmented(s.keySource, { random: s.keyRandom, own: s.keyOwn }, 'random', {
    help: s.keyRandomHelp,
  }),
  secret: field.text(s.secret, '', {
    mono: true,
    placeholder: s.secretPlaceholder,
    maxLength: 4096,
    when: (v) => v.keySource === 'own' && isHmac(v.alg),
  }),
  secretEncoding: field.segmented(s.secretEncoding, { utf8: s.utf8, base64: s.base64 }, 'utf8', {
    when: (v) => v.keySource === 'own' && isHmac(v.alg),
  }),
  privateKey: field.text(s.privateKey, '', {
    multiline: true,
    mono: true,
    placeholder: s.privateKeyPlaceholder,
    maxLength: 16_384,
    when: (v) => v.keySource === 'own' && !isHmac(v.alg),
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
