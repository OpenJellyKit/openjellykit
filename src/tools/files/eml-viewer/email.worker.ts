import { messageBuffers, type EmailMessage } from '@/engines/email-message';
import { exposeWorker, transfer } from '@/lib/worker';
import { openEmailFile, openMailboxEntry, sampleMsg, type Opened } from './logic';

/*
 * Parsing a message, and above all splitting a mailbox, can take far longer
 * than a frame on input nobody controls, so it happens here. The files of a
 * message are handed back without copying.
 */
const api = {
  async open(file: Blob, onProgress?: (fraction: number) => void): Promise<Opened> {
    const opened = await openEmailFile(file, onProgress);
    return opened.kind === 'message' ? transfer(opened, messageBuffers(opened.message)) : opened;
  },

  /** The Outlook sample, built and read here because both need the `.msg` code. */
  async outlookSample(): Promise<Opened> {
    return api.open(new Blob([await sampleMsg()]));
  },

  async openEntry(file: Blob, start: number, end: number): Promise<EmailMessage> {
    const message = await openMailboxEntry(file, { start, end });
    return transfer(message, messageBuffers(message));
  },
};

export type EmailWorkerApi = typeof api;

exposeWorker(api);
