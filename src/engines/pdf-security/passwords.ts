import { ToolError } from '@/lib/errors';
import { charCount } from '@/lib/text';
import { encrypt, type QpdfEncryptJob, type QpdfPermissions } from '@/lib/vendor/qpdf';
import { restrictsAnything } from './permissions';
import { s } from './strings';

/** AES-256 PDF passwords are UTF-8, and readers use only the first 127 bytes. */
export const MAX_PASSWORD_BYTES = 127;

/**
 * PDF 2.0 readers prepare a typed password with SASLprep, whose core is NFKC.
 * qpdf writes the bytes it is given, so new passwords are put in that form
 * first: what a reader computes from the same keystrokes then matches.
 */
export function preparePassword(password: string): string {
  return password.normalize('NFKC');
}

export type PasswordStrength = 'empty' | 'weak' | 'fair' | 'strong';

/**
 * A plain length rule, counted in characters as a person sees them: under 8
 * is weak, 8 to 11 fair, 12 or more strong. One character repeated is weak
 * at any length. It cannot see that a password is a common word or reused.
 */
export function passwordStrength(password: string): {
  level: PasswordStrength;
  characters: number;
} {
  const characters = charCount(password);
  if (characters === 0) return { level: 'empty', characters };
  const distinct = new Set(password).size;
  if (characters < 8 || distinct === 1) return { level: 'weak', characters };
  return { level: characters < 12 ? 'fair' : 'strong', characters };
}

/** The new passwords a person typed, each with its confirmation. */
export type NewPasswords = {
  userPassword: string;
  userConfirm: string;
  ownerPassword: string;
  ownerConfirm: string;
};

export type PasswordField = keyof NewPasswords;

/** A message for each field that is not ready, keyed by field. */
export type PasswordProblems = Partial<Record<PasswordField, string>>;

export type EncryptionRequest = {
  /**
   * True when the new file needs a password to open. False writes an empty
   * open password: the file opens for anyone and only the permissions apply.
   */
  openPassword: boolean;
  permissions: QpdfPermissions;
};

/** True when the request needs an owner password of its own: it restricts something. */
export function needsOwnerPassword(request: EncryptionRequest): boolean {
  return restrictsAnything(request.permissions);
}

function problemWith(password: string): string | undefined {
  if (password.includes('\u0000')) return s.hasNul;
  const bytes = new TextEncoder().encode(preparePassword(password)).length;
  if (bytes > MAX_PASSWORD_BYTES) return s.tooLong(bytes);
  return undefined;
}

/**
 * What is wrong with the passwords for a request, field by field. Fields the
 * request does not use are not checked: the owner password when nothing is
 * restricted, the open password when the file is to open without one.
 */
export function checkNewPasswords(
  passwords: NewPasswords,
  request: EncryptionRequest,
): PasswordProblems {
  const problems: PasswordProblems = {};
  const user = passwords.userPassword;
  if (request.openPassword) {
    const problem = user === '' ? s.enterPassword : problemWith(user);
    if (problem) problems.userPassword = problem;
    else if (passwords.userConfirm === '') problems.userConfirm = s.confirmPassword;
    else if (passwords.userConfirm !== user) problems.userConfirm = s.confirmMismatch;
  }
  if (needsOwnerPassword(request)) {
    const owner = passwords.ownerPassword;
    const problem =
      owner === ''
        ? s.enterOwnerPassword
        : request.openPassword && preparePassword(owner) === preparePassword(user)
          ? s.ownerSameAsOpen
          : problemWith(owner);
    if (problem) problems.ownerPassword = problem;
    else if (passwords.ownerConfirm === '') problems.ownerConfirm = s.confirmPassword;
    else if (passwords.ownerConfirm !== owner) problems.ownerConfirm = s.confirmMismatch;
  }
  return problems;
}

/**
 * The engine job for a request, or a `ToolError` for the first problem.
 *
 * Without restrictions the owner password is the open password: a separate
 * one would guard nothing. A request with no open password must restrict
 * something, or it would write an encrypted file that protects nothing.
 */
export function encryptionJob(passwords: NewPasswords, request: EncryptionRequest): QpdfEncryptJob {
  const owned = needsOwnerPassword(request);
  if (!request.openPassword && !owned) {
    throw new ToolError(s.nothingRestricted, { detail: s.nothingRestrictedDetail });
  }
  const problems = checkNewPasswords(passwords, request);
  const first = Object.values(problems)[0];
  if (first !== undefined) {
    const detail =
      first === s.enterOwnerPassword
        ? s.ownerNeededDetail
        : first === s.ownerSameAsOpen
          ? s.ownerSameAsOpenDetail
          : undefined;
    throw new ToolError(first, { detail });
  }
  const user = request.openPassword ? preparePassword(passwords.userPassword) : '';
  return encrypt({
    userPassword: user,
    ownerPassword: owned ? preparePassword(passwords.ownerPassword) : user,
    bits: 256,
    permissions: request.permissions,
  });
}
