/**
 * PDF passwords and permissions, on top of the self-hosted qpdf engine
 * (`@/lib/vendor/qpdf`). Framework-free; see README.md.
 *
 *   import { encryptionJob, applyEncryption, inspectSecurity } from '@/engines/pdf-security';
 */
export {
  ALLOW_EVERYTHING,
  CHANGING_LEVELS,
  PRINTING_LEVELS,
  changingLevelOf,
  restrictsAnything,
  samePermissions,
  toQpdfPermissions,
  type ChangingLevel,
  type PdfPermissions,
  type PrintingLevel,
} from './permissions';
export {
  MAX_PASSWORD_BYTES,
  checkNewPasswords,
  encryptionJob,
  needsOwnerPassword,
  passwordStrength,
  preparePassword,
  type EncryptionRequest,
  type NewPasswords,
  type PasswordField,
  type PasswordProblems,
  type PasswordStrength,
} from './passwords';
export {
  detailsOf,
  readSecurityState,
  type EncryptionDetails,
  type EncryptionMethod,
  type ReadPermissions,
  type SecurityState,
} from './state';
export {
  applyEncryption,
  inspectSecurity,
  qpdfEngine,
  removeEncryption,
  verifyEncryption,
  type RunOptions,
  type SecurityEngine,
} from './run';
export { securedFileName, type SecurityAction } from './naming';
export type { QpdfPermissions, QpdfReport } from '@/lib/vendor/qpdf';
