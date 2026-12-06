import { formatBytes, formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/email-message', {
  empty: 'This file is empty.',
  notEmail: 'That is not an email file.',
  notEmailDetail:
    'An email file starts with header lines such as From:, To: and Subject:, and this one does not.',
  isMsg: 'This is an Outlook .msg file, not an .eml message.',
  isEml: 'This is an .eml message, not an Outlook .msg file.',
  notMsg: 'That is not an Outlook message (.msg) file.',
  damagedMsg: 'This Outlook message file is damaged or incomplete, so it cannot be read.',
  tooDeep: 'This message nests its parts too deeply to be read safely.',
  tooManyParts: 'This message has too many parts to be read safely.',
  headersTooLarge: 'The headers of this message are too large to be read safely.',
  messageTooLarge: (bytes: number, limit: number) =>
    `This message is ${formatBytes(bytes)}. One message can be at most ${formatBytes(limit)}.`,
  noMessages: 'No messages were found in this mailbox file.',
  tooManyMessages: (limit: number) =>
    `This mailbox holds more than ${formatNumber(limit, 0)} messages, which is more than can be listed at once.`,
});
