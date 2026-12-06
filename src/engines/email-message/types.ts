/** One mailbox. `group` names the RFC 5322 group it was listed in, if any. */
export type EmailAddress = { name: string; address: string; group?: string };

/** A header as the message carries it, unfolded, with encoded words decoded. */
export type EmailHeader = { name: string; value: string };

/** A file carried by a message: an attachment or an image shown inside the HTML body. */
export type EmailFile = {
  /**
   * A name that is safe to save under: one segment, no control characters, not
   * empty or reserved, and distinct (without regard to case) from every other
   * file of the same message.
   */
  name: string;
  /** The name as the message gave it (untrusted; show it only as text), or null. */
  originalName: string | null;
  /** Lowercase MIME type; `application/octet-stream` when the message's is missing or malformed. */
  type: string;
  /** Real size of `bytes`. Sizes the file declares are never used. */
  size: number;
  bytes: Uint8Array<ArrayBuffer>;
  /** Content-ID without its angle brackets, or null. */
  contentId: string | null;
  /** True for a whole message carried as a file (an `.eml` or `.msg` inside the message). */
  message: boolean;
};

/** Which reader produced a message. */
export type EmailFormat = 'eml' | 'msg';

/** One message, normalised from either format. Every field is a fact; none is a sentence. */
export type EmailMessage = {
  format: EmailFormat;
  subject: string | null;
  from: EmailAddress[];
  sender: EmailAddress | null;
  replyTo: EmailAddress[];
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  /** When it was sent, as an ISO 8601 instant in UTC, or null when absent or unreadable. */
  date: string | null;
  /** The date as the message wrote it, or null. */
  dateText: string | null;
  messageId: string | null;
  /** Every header in order, duplicates included. A `.msg` has them only if it was received. */
  headers: EmailHeader[];
  /** The plain-text body, or null when the message has none. */
  text: string | null;
  /**
   * The HTML body exactly as the sender wrote it, or null. Hostile: render it
   * only after `secureEmailHtml` and then only through `<SafeHtml>`.
   */
  html: string | null;
  attachments: EmailFile[];
  /** Images the HTML body shows by Content-ID, kept apart from the attachments. */
  inlineImages: EmailFile[];
  /**
   * Part of the message could not be read: the file ends before the message
   * does (a multipart body without its closing boundary), or an attachment of
   * a `.msg` is damaged and was left out.
   */
  incomplete: boolean;
  /** A `.msg` whose only body is compressed RTF, which is not converted. */
  richTextOnly: boolean;
  /** The Outlook item class of a `.msg` (`IPM.Note`, `IPM.Appointment`…), or null. */
  itemClass: string | null;
};
