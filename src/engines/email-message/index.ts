/**
 * Email messages: `.eml` and `.mbox` (through postal-mime) and Outlook `.msg`
 * (through @kenjiuno/msgreader) read into one model, with safe attachment
 * names and the facts a viewer needs about the HTML body's remote content.
 * Both libraries load on first use. See README.md.
 */
export type { EmailAddress, EmailFile, EmailFormat, EmailHeader, EmailMessage } from './types';
export { parseEmailDate } from './dates';
export {
  cleanFileName,
  extensionForType,
  MAX_NAME_LENGTH,
  normaliseType,
  safeFileNames,
} from './names';
export { detectEmailFile, type EmailFileKind } from './sniff';
export { checkMessageSize, MAX_MESSAGE_BYTES, readEml } from './eml';
export { readMsg, decodeCodePage } from './msg';
export { buildMsg, type MsgAttachmentSpec, type MsgPerson, type MsgSpec } from './msg-writer';
export { createMboxSplitter, unquoteMboxMessage, type MboxMessageRange } from './mbox';
export {
  MAILBOX_CHUNK_BYTES,
  MAX_MAILBOX_MESSAGES,
  readMailboxMessage,
  scanMailbox,
  type ByteSource,
  type MailboxEntry,
  type ScanOptions,
} from './mailbox';
export {
  isMismatchedLink,
  MAX_LINKS,
  secureEmailHtml,
  type EmailLink,
  type SecuredHtml,
} from './html';
export {
  formatAddress,
  formatAddresses,
  headerLines,
  keyHeaders,
  messageBuffers,
  preferredBody,
  type KeyHeader,
} from './format';
