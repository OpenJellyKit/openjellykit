import type { QpdfPermissions, QpdfReport } from '@/lib/vendor/qpdf';
import {
  changingLevelOf,
  restrictsAnything,
  type ChangingLevel,
  type PrintingLevel,
} from './permissions';

/** The cipher a file is encrypted with. RC4 is broken; AES-128 is old but sound. */
export type EncryptionMethod = 'aes-256' | 'aes-128' | 'rc4' | 'unknown';

/** What a reader of the file may do without the owner password. */
export type ReadPermissions = {
  printing: PrintingLevel;
  /** One of the five levels, or 'custom' for a mix no level matches. */
  changing: ChangingLevel | 'custom';
  copying: boolean;
  /**
   * Text extraction for screen readers. The engine's report has no flag for
   * it because PDF 2.0 makes it always allowed for AES-256 files, and qpdf
   * writes it allowed; it is listed so a tool can say so.
   */
  accessibility: true;
  /** The underlying flags, for writing the same permissions again. */
  flags: QpdfPermissions;
};

/** The facts about an encrypted file that can be read once it is open. */
export type EncryptionDetails = {
  method: EncryptionMethod;
  bits: number;
  permissions: ReadPermissions;
  /** Anything at all is held back from a reader. */
  restricted: boolean;
  /** The password that opened it was the owner password, which lifts every restriction. */
  ownerPasswordMatched: boolean;
};

/**
 * A PDF's protection, as a tool needs to know it.
 *
 * - `none`: not encrypted.
 * - `open-password`: needs a password to open. `details` is null until the
 *   right password has been given.
 * - `permissions-only`: encrypted with an empty open password, so any reader
 *   opens it; only the permission flags apply.
 */
export type SecurityState =
  | { protection: 'none'; details: null; repaired: boolean }
  | { protection: 'open-password'; details: EncryptionDetails | null; repaired: boolean }
  | { protection: 'permissions-only'; details: EncryptionDetails; repaired: boolean };

function methodOf(method: string): EncryptionMethod {
  switch (method) {
    case 'AESv3':
      return 'aes-256';
    case 'AESv2':
      return 'aes-128';
    case 'RC4':
      return 'rc4';
    default:
      return 'unknown';
  }
}

/** The facts in a report from a file that opened. */
export function detailsOf(report: QpdfReport): EncryptionDetails {
  const flags = { ...report.permissions };
  return {
    method: methodOf(report.method),
    bits: report.bits,
    permissions: {
      printing: flags.printing,
      changing: changingLevelOf(flags),
      copying: flags.copying,
      accessibility: true,
      flags,
    },
    restricted: restrictsAnything(flags),
    ownerPasswordMatched: report.ownerPasswordMatched,
  };
}

/**
 * Reads a file's protection from the engine's reports.
 *
 * `opened` is the report of a check run without a password: it alone says
 * whether the file needs one. `withPassword`, the report of a check run with
 * the password the person gave, supplies the details: for a file that needs a
 * password they are unknown without it, and for one that does not it tells
 * whether the password was the owner's.
 */
export function readSecurityState(opened: QpdfReport, withPassword?: QpdfReport): SecurityState {
  const repaired = opened.warnings || withPassword?.warnings === true;
  if (!opened.encrypted) return { protection: 'none', details: null, repaired };
  const unlocked =
    withPassword && withPassword.encrypted && !withPassword.passwordRequired
      ? detailsOf(withPassword)
      : null;
  if (opened.passwordRequired) return { protection: 'open-password', details: unlocked, repaired };
  return { protection: 'permissions-only', details: unlocked ?? detailsOf(opened), repaired };
}
