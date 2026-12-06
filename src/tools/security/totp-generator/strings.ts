import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/totp-generator', {
  secret: 'Secret key or otpauth:// link',
  secretPlaceholder: 'JBSWY3DPEHPK3PXP or otpauth://totp/…',
  secretHelp: 'Spaces and lower case are fine. A pasted link fills in the settings below.',
  issuer: 'Issuer',
  issuerPlaceholder: 'Example Co',
  account: 'Account',
  accountPlaceholder: 'name@example.com',
  algorithm: 'Algorithm',
  digits: 'Digits',
  period: 'Period',
  seconds: 'seconds',
  newSecret: 'New random secret',
  clear: 'Clear',
  currentCode: 'Current code',
  nextCode: 'Next code',
  codeFor: 'Code',
  secondsLeft: (n: number) => (n === 1 ? '1 second left' : `${n} seconds left`),
  timeLeft: 'Time left in this period',
  setupQr: 'Setup QR code',
  setupLink: 'Setup link',
  copyLink: 'Copy link',
  copyCode: 'Copy code',
  copySecret: 'Copy secret',
  qrAlt: (label: string) => `QR code that adds ${label} to an authenticator app`,
  qrWarning:
    'Anyone who scans this code or reads this link can produce your codes. Do not share a screenshot of it.',
  qrTooLong: 'The link is too long to fit in a QR code. Shorten the issuer or account name.',
  fromLink: 'Algorithm, digits and period were taken from the link; the fields below are ignored.',
  emptyTitle: 'No secret yet',
  emptyText:
    'Paste the secret or setup link a site gave you, or create a new random secret to set up an authenticator.',
  unnamedAccount: 'this account',
  notBase32: (ch: string) =>
    `“${ch}” cannot appear in a Base32 secret. Only the letters A to Z and the digits 2 to 7 are used.`,
  secretTooShort: 'That secret is too short. Authenticator secrets are at least 16 characters.',
  secretTooLong: 'That secret is longer than any authenticator uses (over 1,024 characters).',
  badPadding: 'The “=” padding may only appear at the end of the secret.',
  hotpLink:
    'This is a counter-based (HOTP) link. This tool makes time-based (TOTP) codes, which is what almost every site uses.',
  badLink: 'That otpauth:// link is not complete. It should look like otpauth://totp/Name?secret=…',
  linkNoSecret: 'That link has no secret= parameter, so there is nothing to make codes from.',
  badAlgorithm: (name: string) =>
    `The link asks for the algorithm “${name}”. Only SHA1, SHA256 and SHA512 are defined for TOTP.`,
  badDigits: (value: string) => `The link asks for ${value} digits. Codes have 6, 7 or 8 digits.`,
  badPeriod: (value: string) =>
    `The link asks for a period of “${value}”. It must be a whole number of seconds from 1 to 300.`,
  noCrypto: 'This browser cannot compute HMAC codes (the Web Crypto API is missing or blocked).',
});
