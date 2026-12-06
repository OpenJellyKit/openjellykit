import { describe, expect, it } from 'vitest';
import { buildMsg, preferredBody, type EmailMessage } from '@/engines/email-message';
import { isToolError } from '@/lib/errors';
import {
  filterEntries,
  formatSent,
  headerReadout,
  openEmailFile,
  openMailboxEntry,
  sampleMsg,
  zipName,
} from './logic';
import { s } from './strings';

const blob = (text: string) => new Blob([text]);

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (isToolError(error)) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const mailbox = [
  'From ana@example.com Tue Nov  3 08:12:44 2026',
  'From: Ana Lima <ana@example.com>',
  'Subject: Invoice 1042',
  'Date: Tue, 3 Nov 2026 09:12:44 +0100',
  '',
  'Please find it attached.',
  '>From the accounts team.',
  '',
  'From bo@example.org Wed Nov  4 10:00:00 2026',
  'From: =?UTF-8?Q?Bj=C3=B6rn?= <bo@example.org>',
  'Subject: Lunch?',
  'Date: Wed, 4 Nov 2026 10:00:00 +0000',
  '',
  'Noodles at one?',
  '',
].join('\n');

describe('openEmailFile', () => {
  it('opens the sample message with its facts', async () => {
    const opened = await openEmailFile(blob(s.sampleMessage));
    expect(opened.kind).toBe('message');
    if (opened.kind !== 'message') return;
    const message = opened.message;
    expect(message.subject).toBe('Site visit on Thursday – agenda and parking');
    expect(message.from).toEqual([{ name: 'Mira Okafor', address: 'mira@studio.example' }]);
    expect(message.text).toContain('the visitor car park is the one behind the café.');
    expect(message.html).toContain('https://track.example/o.gif');
    expect(message.attachments.map((file) => [file.name, file.type])).toEqual([
      ['agenda.txt', 'text/plain'],
    ]);
    expect(preferredBody(message)).toBe('text');
  });

  it('lists a mailbox and opens one of its messages', async () => {
    const file = blob(mailbox);
    const opened = await openEmailFile(file);
    expect(opened.kind).toBe('mailbox');
    if (opened.kind !== 'mailbox') return;
    expect(opened.entries.map((entry) => entry.subject)).toEqual(['Invoice 1042', 'Lunch?']);
    expect(opened.entries[1]?.from).toEqual([{ name: 'Björn', address: 'bo@example.org' }]);
    const first = opened.entries[0];
    if (!first) return;
    const message = await openMailboxEntry(file, first);
    expect(message.text).toBe('Please find it attached.\nFrom the accounts team.\n');
  });

  it('opens a mailbox of one message as that message', async () => {
    const opened = await openEmailFile(blob(mailbox.split('\n\nFrom bo')[0] ?? ''));
    expect(opened.kind === 'message' && opened.message.subject).toBe('Invoice 1042');
  });

  it('reports progress while a mailbox is split', async () => {
    const seen: number[] = [];
    await openEmailFile(blob(mailbox), (fraction) => seen.push(fraction));
    expect(seen.at(-1)).toBe(1);
  });

  it('opens an Outlook file as a message, whatever its name', async () => {
    const opened = await openEmailFile(new Blob([await buildMsg({ subject: 'x', text: 'y' })]));
    expect(opened.kind === 'message' && [opened.message.format, opened.message.text]).toEqual([
      'msg',
      'y',
    ]);
  });

  it('refuses empty and non-email files in the engine’s words', async () => {
    expect(await failure(openEmailFile(blob('')))).toBe('This file is empty.');
    expect(await failure(openEmailFile(blob('{"not": "an email"}')))).toBe(
      'That is not an email file.',
    );
    expect(await failure(openEmailFile(blob('From \n\n')))).toBe(
      'No messages were found in this mailbox file.',
    );
  });
});

describe('filterEntries', () => {
  it('matches sender or subject, ignoring case', async () => {
    const opened = await openEmailFile(blob(mailbox));
    if (opened.kind !== 'mailbox') throw new Error('expected a mailbox');
    expect(filterEntries(opened.entries, 'INVOICE').map((entry) => entry.index)).toEqual([0]);
    expect(filterEntries(opened.entries, 'BJÖRN').map((entry) => entry.index)).toEqual([1]);
    expect(filterEntries(opened.entries, '  ')).toHaveLength(2);
    expect(filterEntries(opened.entries, 'nothing')).toEqual([]);
  });
});

describe('presentation', () => {
  const message: EmailMessage = {
    format: 'eml',
    subject: 'Hello',
    from: [{ name: 'Ana', address: 'ana@example.com' }],
    sender: null,
    replyTo: [],
    to: [{ name: '', address: 'bo@example.org' }],
    cc: [],
    bcc: [],
    date: '2026-12-07T16:40:12.000Z',
    dateText: 'Mon, 7 Dec 2026 16:40:12 +0000',
    messageId: '<m@x>',
    headers: [],
    text: 'Hi',
    html: null,
    attachments: [],
    inlineImages: [],
    incomplete: false,
    richTextOnly: false,
    itemClass: null,
  };

  it('formats the sent time in a given zone', () => {
    expect(formatSent('2026-12-07T16:40:12.000Z', 'UTC')).toBe('Dec 7, 2026, 4:40 PM');
    expect(formatSent('2026-12-07T16:40:12.000Z', 'Asia/Tokyo')).toBe('Dec 8, 2026, 1:40 AM');
  });

  it('lists the key headers with labels, and the date as written', () => {
    const [section] = headerReadout(message, 'UTC').sections;
    expect(
      section?.kind === 'rows' && section.rows.map((row) => [row.label, row.value, row.hint]),
    ).toEqual([
      ['From', 'Ana <ana@example.com>', undefined],
      ['To', 'bo@example.org', undefined],
      ['Date', 'Dec 7, 2026, 4:40 PM', 'As written: Mon, 7 Dec 2026 16:40:12 +0000'],
      ['Message ID', '<m@x>', undefined],
    ]);
  });

  it('shows a date it could not read as written', () => {
    const [section] = headerReadout({ ...message, date: null, dateText: 'someday' }).sections;
    expect(section?.kind === 'rows' && section.rows.find((row) => row.label === 'Date')).toEqual({
      label: 'Date',
      value: 'someday',
      hint: s.unreadableDate,
    });
  });

  it('has no rows for a message without headers', () => {
    expect(
      headerReadout({ ...message, from: [], to: [], dateText: null, date: null, messageId: null })
        .sections,
    ).toEqual([]);
  });

  it('names the ZIP of attachments after the file', () => {
    expect(zipName('Invoice 1042.eml')).toBe('Invoice 1042-attachments.zip');
    expect(zipName('mailbox')).toBe('mailbox-attachments.zip');
  });
});

const encode = (text: string) => new TextEncoder().encode(text);

async function openMessage(file: Blob): Promise<EmailMessage> {
  const opened = await openEmailFile(file);
  if (opened.kind !== 'message') throw new Error('expected a message');
  return opened.message;
}

describe('Outlook .msg files', () => {
  it('builds a sample that is a genuine .msg and opens with its facts', async () => {
    const bytes = await sampleMsg();
    expect([...bytes.subarray(0, 8)]).toEqual([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const message = await openMessage(new Blob([bytes]));
    expect(message.format).toBe('msg');
    expect(message.subject).toBe(s.outlookSampleSubject);
    expect(message.from).toEqual([
      { name: s.outlookSampleFrom, address: 'priya.raman@finance.example' },
    ]);
    expect(message.to).toEqual([{ name: s.outlookSampleTo, address: 'dan.okoro@studio.example' }]);
    expect(message.cc).toEqual([{ name: s.outlookSampleCc, address: 'desk@finance.example' }]);
    expect(message.date).toBe('2026-12-03T09:15:00.000Z');
    expect(message.text).toBe(s.outlookSampleText);
    expect(message.html).toBe(s.outlookSampleHtml);
    expect(preferredBody(message)).toBe('text');
    expect(message.attachments.map((file) => [file.name, file.type, file.size])).toEqual([
      [s.outlookSampleCsvName, 'text/csv', encode(s.outlookSampleCsv).length],
    ]);
    expect(new TextDecoder().decode(message.attachments[0]?.bytes)).toBe(s.outlookSampleCsv);
    expect(message.incomplete).toBe(false);
  });

  it('offers hostile attachment names safely and an attached message as .msg', async () => {
    const inner = await buildMsg({ subject: 'Inner' });
    const message = await openMessage(
      new Blob([
        await buildMsg({
          subject: 'Files',
          attachments: [
            { name: '../../etc/passwd', bytes: encode('a') },
            { name: '__proto__', bytes: encode('b') },
            { name: 'CON.txt', bytes: encode('c') },
            { name: 'same.txt', bytes: encode('d') },
            { name: 'same.txt', bytes: encode('e') },
            { name: 'forwarded.msg', type: 'application/vnd.ms-outlook', bytes: inner },
          ],
        }),
      ]),
    );
    expect(message.attachments.map((file) => [file.name, file.originalName])).toEqual([
      ['passwd', '../../etc/passwd'],
      ['___proto__', '__proto__'],
      ['_CON.txt', 'CON.txt'],
      ['same.txt', 'same.txt'],
      ['same (2).txt', 'same.txt'],
      ['forwarded.msg', 'forwarded.msg'],
    ]);
  });

  it('refuses damaged, blank and foreign compound files in the engine’s words', async () => {
    const whole = await buildMsg({ subject: 'x', text: 'y'.repeat(5000) });
    const damaged = 'This Outlook message file is damaged or incomplete, so it cannot be read.';
    expect(await failure(openEmailFile(new Blob([whole.subarray(0, 700)])))).toBe(damaged);
    const blank = new Uint8Array(1024);
    blank.set(whole.subarray(0, 8));
    expect(await failure(openEmailFile(new Blob([blank])))).toBe(damaged);
    expect(
      await failure(openEmailFile(new Blob([await buildMsg({ subject: 'x', itemClass: '' })]))),
    ).toBe('That is not an Outlook message (.msg) file.');
    expect(await failure(openEmailFile(new Blob(['PK\u0003\u0004 a zip, not a message'])))).toBe(
      'That is not an email file.',
    );
  });

  it('opens an .eml message saved under a .msg name, by its content', async () => {
    const message = await openMessage(
      new File(['From: Ana <ana@example.com>\r\nSubject: Hi\r\n\r\nHello\r\n'], 'note.msg'),
    );
    expect([message.format, message.subject, message.text]).toEqual(['eml', 'Hi', 'Hello\n']);
  });

  it('refuses an Outlook file over the size limit before reading it whole', async () => {
    const head = (await buildMsg({ subject: 'x' })).subarray(0, 512);
    const huge = {
      size: 101 * 1024 * 1024,
      slice: (start = 0, end = 512) => new Blob([head.subarray(start, end)]),
      arrayBuffer: () => Promise.reject(new Error('read whole')),
    };
    expect(await failure(openEmailFile(huge as unknown as Blob))).toBe(
      'This message is 101 MB. One message can be at most 100 MB.',
    );
  });

  describe('presentation', () => {
    const message: EmailMessage = {
      format: 'msg',
      subject: 'Hello',
      from: [{ name: 'Ana', address: 'ana@example.com' }],
      sender: null,
      replyTo: [],
      to: [{ name: '', address: 'bo@example.org' }],
      cc: [],
      bcc: [],
      date: '2026-12-07T16:40:12.000Z',
      dateText: 'Mon, 07 Dec 2026 16:40:12 GMT',
      messageId: null,
      headers: [],
      text: 'Hi',
      html: null,
      attachments: [],
      inlineImages: [],
      incomplete: false,
      richTextOnly: false,
      itemClass: 'IPM.Note',
    };

    it('formats the sent time in another zone', () => {
      expect(formatSent('2026-12-07T16:40:12.000Z', 'America/New_York')).toBe(
        'Dec 7, 2026, 11:40 AM',
      );
    });

    it('lists the key facts with labels, and the date as recorded', () => {
      const [section] = headerReadout(message, 'UTC').sections;
      expect(
        section?.kind === 'rows' && section.rows.map((row) => [row.label, row.value, row.hint]),
      ).toEqual([
        ['From', 'Ana <ana@example.com>', undefined],
        ['To', 'bo@example.org', undefined],
        ['Date', 'Dec 7, 2026, 4:40 PM', 'As recorded: Mon, 07 Dec 2026 16:40:12 GMT'],
      ]);
    });

    it('names an Outlook item that is not a plain message', () => {
      const [section] = headerReadout({
        ...message,
        itemClass: 'IPM.Schedule.Meeting.Request',
      }).sections;
      expect(section?.kind === 'rows' && section.rows.at(-1)).toEqual({
        label: s.itemType,
        value: 'IPM.Schedule.Meeting.Request',
        mono: true,
      });
      const [plain] = headerReadout({ ...message, itemClass: 'ipm.note' }).sections;
      expect(plain?.kind === 'rows' && plain.rows.some((row) => row.label === s.itemType)).toBe(
        false,
      );
      const [eml] = headerReadout({ ...message, format: 'eml', itemClass: 'IPM.Task' }).sections;
      expect(eml?.kind === 'rows' && eml.rows.some((row) => row.label === s.itemType)).toBe(false);
    });

    it('shows a date it could not read as recorded', () => {
      const [section] = headerReadout({ ...message, date: null, dateText: 'someday' }).sections;
      expect(section?.kind === 'rows' && section.rows.find((row) => row.label === 'Date')).toEqual({
        label: 'Date',
        value: 'someday',
        hint: s.unreadableDate,
      });
    });

    it('has no rows for an item without facts', () => {
      expect(
        headerReadout({ ...message, from: [], to: [], dateText: null, date: null, itemClass: null })
          .sections,
      ).toEqual([]);
    });

    it('names the ZIP of attachments after the file, or a fallback', () => {
      expect(zipName('Budget review.msg')).toBe('Budget review-attachments.zip');
      expect(zipName('')).toBe('message-attachments.zip');
    });
  });
});
