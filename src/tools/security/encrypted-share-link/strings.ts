import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/encrypted-share-link', {
  writeTitle: 'Note',
  noteLabel: 'Note to share',
  notePlaceholder: 'The Wi-Fi password, a door code, a recovery phrase…',
  sample:
    'Guest Wi-Fi: Lighthouse-5G\nPassword: tidal-copper-ferns-82\nThe router is in the hall cupboard if it needs a restart.',
  loadSample: 'Load sample',
  requirePassword: 'Also require a password',
  requirePasswordHelp: 'Send the password another way: a call, or a different app.',
  password: 'Password',
  create: 'Create link',
  creating: 'Encrypting…',
  linkTitle: 'Link',
  linkLabel: 'Encrypted link',
  copyLink: 'Copy link',
  linkWhat: 'link',
  linkLength: (characters: number) => `${formatNumber(characters, 0)} characters.`,
  longLink:
    'This link is long. Some chat apps and mail clients cut long links short; if the person cannot open it, send a shorter note.',
  linkHint:
    'Anyone who has the whole link can read the note. The part after # never reaches a server, but it stays in browser history.',
  bytesUsed: (used: number, max: number) =>
    `${formatNumber(used, 0)} of ${formatNumber(max, 0)} bytes`,

  readTitle: 'Encrypted note',
  readIntro: 'This link holds an encrypted note. It is decrypted here, in your browser.',
  readPasswordIntro:
    'This note is protected by a password as well. Ask the person who sent the link for it.',
  show: 'Show note',
  opening: 'Decrypting…',
  noteShown: 'Note decrypted.',
  decrypted: 'Decrypted note',
  copyNote: 'Copy note',
  noteWhat: 'note',
  writeNew: 'Write a new note',

  emptyNote: 'Write a note first.',
  noteTooLong: (max: number) =>
    `This note is longer than ${formatNumber(max, 0)} bytes. Links that long are cut short by many apps; share a file instead.`,
  noPassword: 'Enter the password.',
  damagedLink:
    'This link is incomplete. Copy it again from the message, making sure nothing after the # is lost.',
  changedLink: 'This link has been changed or cut short, so the note cannot be decrypted.',
  noWebCrypto:
    'This browser cannot encrypt here (Web Crypto is not available). Use a current browser.',
});
