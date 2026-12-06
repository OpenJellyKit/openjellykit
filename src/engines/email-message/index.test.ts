import { describe, expect, it } from 'vitest';
import { isToolError } from '@/lib/errors';
import {
  buildMsg,
  checkMessageSize,
  cleanFileName,
  createMboxSplitter,
  decodeCodePage,
  detectEmailFile,
  formatAddress,
  formatAddresses,
  headerLines,
  keyHeaders,
  MAX_NAME_LENGTH,
  messageBuffers,
  preferredBody,
  normaliseType,
  parseEmailDate,
  readEml,
  readMailboxMessage,
  readMsg,
  safeFileNames,
  scanMailbox,
  unquoteMboxMessage,
} from './index';
import { writeCompoundFile } from './cfb';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);
const crlf = (lines: string[]) => bytes(lines.join('\r\n'));
const latin1 = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const b64 = (data: Uint8Array | string) =>
  Buffer.from(typeof data === 'string' ? bytes(data) : data).toString('base64');

async function failure(promise: Promise<unknown>): Promise<{ message: string; detail?: string }> {
  try {
    await promise;
  } catch (error) {
    if (isToolError(error)) return { message: error.message, detail: error.detail };
    throw error;
  }
  throw new Error('expected a ToolError');
}

const HEADERS = [
  'From: Ana Lima <ana@example.com>',
  'To: Bo <bo@example.org>',
  'Subject: Plans',
  'Date: Tue, 3 Nov 2026 09:12:44 +0100',
  'Message-ID: <plans-1@example.com>',
  'MIME-Version: 1.0',
];

describe('parseEmailDate', () => {
  it('reads RFC 5322 dates with numeric zones, comments and no weekday', () => {
    expect(parseEmailDate('Tue, 3 Nov 2026 09:12:44 +0100 (CET)')).toBe('2026-11-03T08:12:44.000Z');
    expect(parseEmailDate('3 Nov 2026 09:12 -0530')).toBe('2026-11-03T14:42:00.000Z');
    expect(parseEmailDate('Sun, 29 Feb 2032 23:59:59 +0000')).toBe('2032-02-29T23:59:59.000Z');
  });

  it('reads named zones, two-digit years and ISO 8601', () => {
    expect(parseEmailDate('Mon, 1 Jan 01 00:00:00 EST')).toBe('2001-01-01T05:00:00.000Z');
    expect(parseEmailDate('1 Jan 99 12:00:00 GMT')).toBe('1999-01-01T12:00:00.000Z');
    expect(parseEmailDate('2026-11-03T09:12:44+01:00')).toBe('2026-11-03T08:12:44.000Z');
    expect(parseEmailDate('1 Jan 2026 10:00:00')).toBe('2026-01-01T10:00:00.000Z');
  });

  it('refuses what is not a date', () => {
    for (const text of [
      '',
      null,
      'yesterday',
      '31 Feb 2026 10:00 +0000',
      '1 Jan 2026 25:00 +0000',
      '1 Foo 2026 10:00',
    ])
      expect(parseEmailDate(text)).toBeNull();
  });
});

describe('cleanFileName and safeFileNames', () => {
  it('keeps only the last path segment', () => {
    expect(cleanFileName('../../x')).toBe('x');
    expect(cleanFileName('C:\\Windows\\system32\\evil.dll')).toBe('evil.dll');
    expect(cleanFileName('/etc/passwd')).toBe('passwd');
  });

  it('removes control, invisible and bidirectional characters', () => {
    expect(cleanFileName('report\nfinal.pdf')).toBe('reportfinal.pdf');
    expect(cleanFileName('invoice\u202Efdp.exe')).toBe('invoicefdp.exe');
    expect(cleanFileName('a\u0000b\u200Bc.txt')).toBe('abc.txt');
  });

  it('replaces characters Windows refuses and trims dots and spaces', () => {
    expect(cleanFileName('what? "now" <ok>|*.txt')).toBe('what_ _now_ _ok___.txt');
    expect(cleanFileName('  ..hidden.txt. . ')).toBe('hidden.txt');
  });

  it('guards reserved and special names', () => {
    expect(cleanFileName('CON')).toBe('_CON');
    expect(cleanFileName('nul.txt')).toBe('_nul.txt');
    expect(cleanFileName('__proto__')).toBe('___proto__');
    expect(cleanFileName('constructor')).toBe('_constructor');
    expect(cleanFileName('console.log')).toBe('console.log');
  });

  it('returns null for names with nothing usable', () => {
    for (const name of [null, undefined, '', '..', '/', '\u202E', ' . ', '...', '\n'])
      expect(cleanFileName(name)).toBeNull();
  });

  it('shortens long names and keeps the extension', () => {
    const name = cleanFileName(`${'é'.repeat(400)}.PDF`) ?? '';
    expect(Array.from(name)).toHaveLength(MAX_NAME_LENGTH);
    expect(name.endsWith('.PDF')).toBe(true);
  });

  it('names unnamed files by type and makes every name distinct without regard to case', () => {
    expect(
      safeFileNames([
        { name: null, type: 'application/pdf' },
        { name: 'a.txt', type: 'text/plain' },
        { name: 'A.TXT', type: 'text/plain' },
        { name: '../a.txt', type: 'text/plain' },
        { name: '', type: 'image/png', inline: true },
        { name: null, type: 'application/x-unknown' },
      ]),
    ).toEqual([
      'attachment-1.pdf',
      'a.txt',
      'A (2).txt',
      'a (3).txt',
      'image-5.png',
      'attachment-6.bin',
    ]);
  });

  it('normalises MIME types', () => {
    expect(normaliseType('Text/HTML; charset=utf-8')).toBe('text/html');
    expect(normaliseType('nonsense')).toBe('application/octet-stream');
    expect(normaliseType('text/html\r\nX-Evil: 1')).toBe('application/octet-stream');
    expect(normaliseType(undefined)).toBe('application/octet-stream');
  });
});

describe('detectEmailFile', () => {
  it('tells messages, mailboxes, Outlook files and others apart', () => {
    expect(detectEmailFile(crlf([...HEADERS, '', 'Hi']))).toBe('eml');
    expect(detectEmailFile(bytes('\uFEFF\r\n' + HEADERS.join('\n') + '\n\nHi'))).toBe('eml');
    expect(detectEmailFile(bytes('From a@b Sat Jan  3 01:05:34 1996\nSubject: x\n\nbody'))).toBe(
      'mbox',
    );
    expect(
      detectEmailFile(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])),
    ).toBe('msg');
    expect(detectEmailFile(bytes('just some text\nwith lines'))).toBe('unknown');
    expect(detectEmailFile(bytes('Name: value\n\nnot a message header'))).toBe('unknown');
    expect(detectEmailFile(bytes('%PDF-1.7\n'))).toBe('unknown');
    expect(detectEmailFile(new Uint8Array(0))).toBe('unknown');
  });
});

describe('readEml', () => {
  it('reads headers, a plain body and RFC 2047 encoded words', async () => {
    const message = await readEml(
      crlf([
        'From: =?ISO-8859-1?Q?Andr=E9_M=FCller?= <andre@example.com>',
        'To: a@example.com, Team: b@example.com, c@example.com;',
        'Cc: "Lee, Kim" <kim@example.net>',
        'Reply-To: replies@example.com',
        'Subject: =?UTF-8?B?5pel5pys6Kqe?= and =?UTF-8?Q?caf=C3=A9_=F0=9F=8E=89?=',
        'Date: Tue, 3 Nov 2026 09:12:44 +0100 (CET)',
        'Message-ID: <x1@example.com>',
        'Content-Type: text/plain; charset=utf-8',
        '',
        'Hello 👋 world',
      ]),
    );
    expect(message.format).toBe('eml');
    expect(message.from).toEqual([{ name: 'André Müller', address: 'andre@example.com' }]);
    expect(message.to).toEqual([
      { name: '', address: 'a@example.com' },
      { name: '', address: 'b@example.com', group: 'Team' },
      { name: '', address: 'c@example.com', group: 'Team' },
    ]);
    expect(formatAddresses(message.cc)).toBe('"Lee, Kim" <kim@example.net>');
    expect(message.replyTo).toEqual([{ name: '', address: 'replies@example.com' }]);
    expect(message.subject).toBe('日本語 and café 🎉');
    expect(message.date).toBe('2026-11-03T08:12:44.000Z');
    expect(message.dateText).toBe('Tue, 3 Nov 2026 09:12:44 +0100 (CET)');
    expect(message.messageId).toBe('<x1@example.com>');
    expect(message.text?.trim()).toBe('Hello 👋 world');
    expect(message.html).toBeNull();
    expect(message.headers.find((header) => header.name === 'Subject')?.value).toBe(
      '日本語 and café 🎉',
    );
    expect(message.attachments).toEqual([]);
    expect(message.incomplete).toBe(false);
  });

  it('reads multipart/alternative with quoted-printable and base64 bodies', async () => {
    const message = await readEml(
      crlf([
        ...HEADERS,
        'Content-Type: multipart/alternative; boundary="alt"',
        '',
        '--alt',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: quoted-printable',
        '',
        'Caf=C3=A9 at nine, a long line that is soft-=',
        'wrapped.',
        '--alt',
        'Content-Type: text/html; charset=utf-8',
        'Content-Transfer-Encoding: base64',
        '',
        b64('<p>Café at <b>nine</b></p>'),
        '--alt--',
        '',
      ]),
    );
    expect(message.text?.trim()).toBe('Café at nine, a long line that is soft-wrapped.');
    expect(message.html).toBe('<p>Café at <b>nine</b></p>');
  });

  it('decodes non-UTF-8 charsets', async () => {
    const latin = await readEml(
      new Uint8Array([
        ...crlf([...HEADERS, 'Content-Type: text/plain; charset=iso-8859-1', '', '']),
        ...latin1('Grüße aus Köln'),
      ]),
    );
    expect(latin.text?.trim()).toBe('Grüße aus Köln');
    const cyrillic = await readEml(
      new Uint8Array([
        ...crlf([...HEADERS, 'Content-Type: text/plain; charset=koi8-r', '', '']),
        0xf0,
        0xd2,
        0xc9,
        0xd7,
        0xc5,
        0xd4,
      ]),
    );
    expect(cyrillic.text?.trim()).toBe('Привет');
    const japanese = await readEml(
      new Uint8Array([
        ...crlf([...HEADERS, 'Content-Type: text/plain; charset=shift_jis', '', '']),
        0x93,
        0xfa,
        0x96,
        0x7b,
      ]),
    );
    expect(japanese.text?.trim()).toBe('日本');
  });

  it('separates inline images from attachments and makes hostile names safe', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const message = await readEml(
      crlf([
        ...HEADERS,
        'Content-Type: multipart/mixed; boundary="mix"',
        '',
        '--mix',
        'Content-Type: multipart/related; boundary="rel"',
        '',
        '--rel',
        'Content-Type: text/html; charset=utf-8',
        '',
        '<p>Logo: <img src="cid:logo@x"></p>',
        '--rel',
        'Content-Type: image/png',
        'Content-ID: <logo@x>',
        'Content-Transfer-Encoding: base64',
        '',
        b64(png),
        '--rel--',
        '--mix',
        'Content-Type: text/plain; name="../../x"',
        'Content-Disposition: attachment; filename="../../x"',
        '',
        'first',
        '--mix',
        'Content-Type: application/octet-stream',
        'Content-Disposition: attachment; filename="__proto__"',
        'Content-Transfer-Encoding: base64',
        '',
        b64('second'),
        '--mix',
        'Content-Type: application/pdf',
        "Content-Disposition: attachment; filename*=utf-8''bad%0Aname.pdf",
        '',
        '%PDF-1.4',
        '--mix',
        'Content-Type: application/pdf',
        "Content-Disposition: attachment; filename*=utf-8''esc%1Bape%E2%80%AEfdp.exe",
        '',
        '%PDF-1.4',
        '--mix',
        'Content-Type: application/pdf',
        'Content-Disposition: attachment',
        '',
        '%PDF-1.4',
        '--mix',
        'Content-Type: message/rfc822',
        '',
        'From: inner@example.com',
        'Subject: Forwarded',
        '',
        'Inner body',
        '--mix--',
      ]),
    );
    expect(
      message.inlineImages.map((file) => [file.name, file.type, file.contentId, file.size]),
    ).toEqual([['image-1.png', 'image/png', 'logo@x', png.length]]);
    expect([...(message.inlineImages[0]?.bytes ?? [])]).toEqual([...png]);
    expect(message.attachments.map((file) => [file.name, file.originalName, file.type])).toEqual([
      ['x', '../../x', 'text/plain'],
      ['___proto__', '__proto__', 'application/octet-stream'],
      // The parser turns a line break in a name into a space before the engine sees it.
      ['bad name.pdf', 'bad name.pdf', 'application/pdf'],
      ['escapefdp.exe', 'esc\u001bape\u202efdp.exe', 'application/pdf'],
      ['attachment-6.pdf', null, 'application/pdf'],
      ['attachment-7.eml', null, 'message/rfc822'],
    ]);
    expect(new TextDecoder().decode(message.attachments[1]?.bytes)).toBe('second');
    expect(message.attachments[5]?.message).toBe(true);
    expect(new TextDecoder().decode(message.attachments[5]?.bytes)).toContain('Subject: Forwarded');
    expect(message.attachments.every((file) => file.size === file.bytes.length)).toBe(true);
  });

  it('marks a file that stops before its closing boundary as incomplete', async () => {
    const whole = [
      ...HEADERS,
      'Content-Type: multipart/mixed; boundary="cut"',
      '',
      '--cut',
      'Content-Type: text/plain',
      '',
      'The start of something longer',
      '--cut',
      'Content-Type: application/octet-stream',
      'Content-Disposition: attachment; filename="data.bin"',
      'Content-Transfer-Encoding: base64',
      '',
      b64('0123456789'.repeat(20)),
      '--cut--',
    ];
    expect((await readEml(crlf(whole))).incomplete).toBe(false);
    const cut = crlf(whole).subarray(0, crlf(whole).length - 60);
    const message = await readEml(cut);
    expect(message.incomplete).toBe(true);
    expect(message.text?.trim()).toBe('The start of something longer');
  });

  it('refuses an empty file, a non-email file and an Outlook file, in words', async () => {
    expect(await failure(readEml(new Uint8Array(0)))).toEqual({ message: 'This file is empty.' });
    expect(await failure(readEml(bytes('just some text\nwith lines')))).toEqual({
      message: 'That is not an email file.',
      detail:
        'An email file starts with header lines such as From:, To: and Subject:, and this one does not.',
    });
    expect((await failure(readEml(bytes('\u0000\u0001\u0002binary')))).message).toBe(
      'That is not an email file.',
    );
    expect(
      (await failure(readEml(bytes('From a@b Sat Jan  3 01:05:34 1996\n\nno headers')))).message,
    ).toBe('That is not an email file.');
    expect((await failure(readEml(await buildMsg({ subject: 'x' })))).message).toBe(
      'This is an Outlook .msg file, not an .eml message.',
    );
  });

  it('skips an mbox separator line at the start of a single message', async () => {
    const message = await readEml(
      bytes(`From ana@example.com Tue Nov  3 08:12:44 2026\n${HEADERS.join('\n')}\n\nHi`),
    );
    expect(message.subject).toBe('Plans');
    expect(message.headers[0]?.name).toBe('From');
  });

  it('reads a huge header and refuses one over the limit', async () => {
    const big = await readEml(crlf([...HEADERS, `X-Long: ${'a'.repeat(500_000)}`, '', 'Body']));
    expect(big.headers.find((header) => header.name === 'X-Long')?.value).toHaveLength(500_000);
    expect(
      (await failure(readEml(crlf([...HEADERS, `X-Huge: ${'b'.repeat(3_000_000)}`, '', 'Body']))))
        .message,
    ).toBe('The headers of this message are too large to be read safely.');
  });

  it('refuses a MIME tree nested too deeply, without overflowing the stack', async () => {
    const depth = 500;
    const lines = [...HEADERS, 'Content-Type: multipart/mixed; boundary="b0"', ''];
    for (let level = 0; level < depth; level += 1) {
      lines.push(`--b${level}`, `Content-Type: multipart/mixed; boundary="b${level + 1}"`, '');
    }
    lines.push(`--b${depth}`, 'Content-Type: text/plain', '', 'deep');
    expect((await failure(readEml(crlf(lines)))).message).toBe(
      'This message nests its parts too deeply to be read safely.',
    );
  });

  it('reads a message nested a few levels deep', async () => {
    const lines = [...HEADERS, 'Content-Type: multipart/mixed; boundary="b0"', ''];
    for (let level = 0; level < 10; level += 1) {
      lines.push(`--b${level}`, `Content-Type: multipart/mixed; boundary="b${level + 1}"`, '');
    }
    lines.push('--b10', 'Content-Type: text/plain', '', 'deep enough');
    expect((await readEml(crlf(lines))).text?.trim()).toBe('deep enough');
  });

  it('refuses a message over the size limit before parsing it', async () => {
    const huge = new Uint8Array(100 * 1024 * 1024 + 1);
    expect((await failure(readEml(huge))).message).toBe(
      'This message is 100 MB. One message can be at most 100 MB.',
    );
  });
});

const mbox = [
  'From ana@example.com Tue Nov  3 08:12:44 2026',
  'From: Ana <ana@example.com>',
  'Subject: =?UTF-8?Q?First_=E2=9C=93?=',
  'Date: Tue, 3 Nov 2026 09:12:44 +0100',
  '',
  'Line one',
  '>From the archive, quoted once',
  '>>From quoted twice',
  'From inside a paragraph is not a separator',
  '',
  'From bo@example.org Wed Nov  4 10:00:00 2026',
  'From: Bo <bo@example.org>',
  'Subject: Second',
  '  continued',
  '',
  'Body two',
  '',
  'From - Thu Nov  5 11:00:00 2026',
  'Subject: Third',
  'Date: not a date',
  '',
  'Body three',
  '',
].join('\n');

describe('mbox', () => {
  it('splits a mailbox on separator lines that follow a blank line', () => {
    const splitter = createMboxSplitter();
    splitter.write(bytes(mbox));
    const ranges = splitter.end();
    expect(ranges).toHaveLength(3);
    expect(ranges.map((range) => range.envelope)).toEqual([
      'ana@example.com Tue Nov  3 08:12:44 2026',
      'bo@example.org Wed Nov  4 10:00:00 2026',
      '- Thu Nov  5 11:00:00 2026',
    ]);
    const first = bytes(mbox).subarray(ranges[0]?.start, ranges[0]?.end);
    expect(
      new TextDecoder().decode(first).endsWith('From inside a paragraph is not a separator\n'),
    ).toBe(true);
    expect(new TextDecoder().decode(ranges[1]?.header)).toBe(
      'From: Bo <bo@example.org>\nSubject: Second\n  continued\n\n',
    );
  });

  it('gives the same ranges whatever the chunk size', () => {
    const whole = createMboxSplitter();
    whole.write(bytes(mbox));
    const expected = whole.end();
    for (const size of [1, 2, 3, 5, 7, 64]) {
      const splitter = createMboxSplitter();
      const data = bytes(mbox);
      for (let at = 0; at < data.length; at += size) splitter.write(data.subarray(at, at + size));
      expect(splitter.end()).toEqual(expected);
    }
  });

  it('hands over finished messages as it goes and keeps none it has handed over', () => {
    // A mailbox of 100,000 messages once kept every header block until the
    // end: hundreds of megabytes for a large export.
    const expected = (() => {
      const whole = createMboxSplitter();
      whole.write(bytes(mbox));
      return whole.end();
    })();
    const splitter = createMboxSplitter();
    const data = bytes(mbox);
    const taken = [];
    for (let at = 0; at < data.length; at += 16) {
      splitter.write(data.subarray(at, at + 16));
      taken.push(...splitter.take());
    }
    expect(taken.length).toBeGreaterThan(0);
    expect(splitter.take()).toEqual([]);
    expect(splitter.count).toBe(taken.length);
    const rest = splitter.end();
    expect(splitter.count).toBe(expected.length);
    expect(rest.length).toBe(expected.length - taken.length);
    expect([...taken, ...rest]).toEqual(expected);
  });

  it('handles CRLF line breaks and a last message without a final newline', () => {
    const splitter = createMboxSplitter();
    splitter.write(bytes('From a\r\nSubject: one\r\n\r\nx\r\n\r\nFrom b\r\nSubject: two\r\n\r\ny'));
    const ranges = splitter.end();
    expect(ranges.map((range) => range.envelope)).toEqual(['a', 'b']);
    expect(ranges[1]?.end).toBe(
      bytes('From a\r\nSubject: one\r\n\r\nx\r\n\r\nFrom b\r\nSubject: two\r\n\r\ny').length,
    );
  });

  it('unquotes >From lines by one level', () => {
    expect(
      new TextDecoder().decode(
        unquoteMboxMessage(bytes('>From a\n>>From b\n> From c\n>Fromage\nFrom d')),
      ),
    ).toBe('From a\n>From b\n> From c\n>Fromage\nFrom d');
  });

  it('lists a mailbox with subjects, senders and dates, and reports progress', async () => {
    const data = bytes(mbox);
    const seen: number[] = [];
    const entries = await scanMailbox(
      async (start, end) => data.subarray(start, end),
      data.length,
      {
        onProgress: (fraction) => seen.push(fraction),
      },
    );
    expect(entries.map((entry) => [entry.index, entry.subject, entry.date])).toEqual([
      [0, 'First ✓', '2026-11-03T08:12:44.000Z'],
      [1, 'Second continued', null],
      [2, 'Third', null],
    ]);
    expect(entries[0]?.from).toEqual([{ name: 'Ana', address: 'ana@example.com' }]);
    expect(entries[2]?.dateText).toBe('not a date');
    expect(seen.at(-1)).toBe(1);
    const first = await readMailboxMessage(data.subarray(entries[0]?.start, entries[0]?.end));
    expect(first.text).toContain('From the archive, quoted once\n>From quoted twice');
  });

  it('refuses an empty mailbox, one without messages and one with too many', async () => {
    const read = (data: Uint8Array) => async (start: number, end: number) =>
      data.subarray(start, end);
    expect((await failure(scanMailbox(read(new Uint8Array(0)), 0))).message).toBe(
      'This file is empty.',
    );
    const text = bytes('no separators here\n');
    expect((await failure(scanMailbox(read(text), text.length))).message).toBe(
      'No messages were found in this mailbox file.',
    );
    const many = bytes('From a\nSubject: 1\n\nx\n\n'.repeat(5));
    expect((await failure(scanMailbox(read(many), many.length, { maxMessages: 4 }))).message).toBe(
      'This mailbox holds more than 4 messages, which is more than can be listed at once.',
    );
  });

  it('stops when cancelled', async () => {
    const data = bytes(mbox);
    const controller = new AbortController();
    controller.abort();
    await expect(
      scanMailbox(async (start, end) => data.subarray(start, end), data.length, {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });

  it('splits a large mailbox quickly', () => {
    const one = bytes(
      `From x@y Mon Jan  1 00:00:00 2026\nSubject: s\n\n${'body line\n'.repeat(200)}\n`,
    );
    const splitter = createMboxSplitter();
    const started = performance.now();
    for (let count = 0; count < 20_000; count += 1) splitter.write(one);
    expect(splitter.end()).toHaveLength(20_000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('readMsg', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

  it('reads a genuine .msg built in code', async () => {
    const file = await buildMsg({
      subject: 'Quarterly numbers ✓',
      from: { name: 'Ana Lima', address: 'ana@example.com' },
      to: [{ name: 'Bo', address: 'bo@example.org' }],
      cc: [{ address: 'kim@example.net' }],
      bcc: [{ name: 'Audit', address: 'audit@example.com' }],
      date: new Date('2026-11-03T08:12:44Z'),
      text: 'See the attached sheet. 日本語',
      html: '<p>See the <b>attached</b> sheet. <img src="cid:chart@x"></p>',
      headers:
        'Received: from mx.example.com\r\nReply-To: Desk <desk@example.com>\r\nSubject: =?UTF-8?Q?Quarterly_numbers_=E2=9C=93?=\r\n',
      attachments: [
        { name: 'numbers.csv', type: 'text/csv', bytes: bytes('a,b\n1,2\n') },
        { name: 'chart.png', type: 'image/png', bytes: png, contentId: '<chart@x>', hidden: true },
        { name: '../../x', bytes: bytes('x') },
        { name: 'line\nbreak.txt', bytes: bytes('y') },
        { name: '__proto__', bytes: bytes('z') },
        { bytes: bytes('nameless') },
      ],
    });
    const message = await readMsg(file);
    expect(message.format).toBe('msg');
    expect(message.subject).toBe('Quarterly numbers ✓');
    expect(message.from).toEqual([{ name: 'Ana Lima', address: 'ana@example.com' }]);
    expect(message.to).toEqual([{ name: 'Bo', address: 'bo@example.org' }]);
    expect(message.cc).toEqual([{ name: '', address: 'kim@example.net' }]);
    expect(message.bcc).toEqual([{ name: 'Audit', address: 'audit@example.com' }]);
    expect(message.date).toBe('2026-11-03T08:12:44.000Z');
    expect(message.text).toBe('See the attached sheet. 日本語');
    expect(message.html).toBe('<p>See the <b>attached</b> sheet. <img src="cid:chart@x"></p>');
    expect(message.headers.map((header) => header.name)).toEqual([
      'Received',
      'Reply-To',
      'Subject',
    ]);
    expect(message.headers[2]?.value).toBe('Quarterly numbers ✓');
    expect(message.replyTo).toEqual([{ name: 'Desk', address: 'desk@example.com' }]);
    expect(message.itemClass).toBe('IPM.Note');
    expect(message.inlineImages.map((file) => [file.name, file.contentId, file.size])).toEqual([
      ['chart.png', 'chart@x', png.length],
    ]);
    expect(message.attachments.map((file) => [file.name, file.originalName, file.type])).toEqual([
      ['numbers.csv', 'numbers.csv', 'text/csv'],
      ['x', '../../x', 'application/octet-stream'],
      ['linebreak.txt', 'line\nbreak.txt', 'text/plain'],
      ['___proto__', '__proto__', 'application/octet-stream'],
      ['attachment-6.bin', null, 'application/octet-stream'],
    ]);
    expect(new TextDecoder().decode(message.attachments[0]?.bytes)).toBe('a,b\n1,2\n');
    expect(message.incomplete).toBe(false);
    expect(message.richTextOnly).toBe(false);
  });

  it('reads a message with no body, no recipients and no date', async () => {
    const message = await readMsg(await buildMsg({ subject: '' }));
    expect(message.subject).toBe('');
    expect(message.text).toBeNull();
    expect(message.html).toBeNull();
    expect(message.date).toBeNull();
    expect(message.to).toEqual([]);
    expect(message.headers).toEqual([]);
  });

  it('refuses an empty, truncated, foreign or .eml file in words', async () => {
    expect((await failure(readMsg(new Uint8Array(0)))).message).toBe('This file is empty.');
    const file = await buildMsg({ subject: 'x', text: 'y'.repeat(5000) });
    expect((await failure(readMsg(file.subarray(0, 700)))).message).toBe(
      'This Outlook message file is damaged or incomplete, so it cannot be read.',
    );
    expect((await failure(readMsg(file.subarray(0, 8)))).message).toBe(
      'This Outlook message file is damaged or incomplete, so it cannot be read.',
    );
    const blank = new Uint8Array(1024);
    blank.set(file.subarray(0, 8));
    expect((await failure(readMsg(blank))).message).toBe(
      'This Outlook message file is damaged or incomplete, so it cannot be read.',
    );
    const swapped = file.slice();
    swapped.set([0xff, 0xfe], 28);
    expect((await failure(readMsg(swapped))).message).toBe(
      'This Outlook message file is damaged or incomplete, so it cannot be read.',
    );
    // A compound file that is not an Outlook item has no message class.
    expect((await failure(readMsg(await buildMsg({ subject: 'x', itemClass: '' })))).message).toBe(
      'That is not an Outlook message (.msg) file.',
    );
    expect((await failure(readMsg(bytes('%PDF-1.7 not a message')))).message).toBe(
      'That is not an Outlook message (.msg) file.',
    );
    expect((await failure(readMsg(crlf([...HEADERS, '', 'Hi'])))).message).toBe(
      'This is an .eml message, not an Outlook .msg file.',
    );
  });

  it('refuses, without hanging, a compound file whose header counts more sectors than it has', async () => {
    const damaged = 'This Outlook message file is damaged or incomplete, so it cannot be read.';
    const file = await buildMsg({ subject: 'x', text: 'y' });
    // Header fields: FAT sectors at 44, mini FAT sectors at 64, first and
    // number of DIFAT sectors at 68 and 72. A chain of 2^31 DIFAT sectors
    // through a file of a few sectors once looped for hours.
    for (const [offset, value] of [
      [72, 0x7fffffff],
      [44, 0x7fffffff],
      [64, 0x7fffffff],
    ] as const) {
      const hostile = file.slice();
      const view = new DataView(hostile.buffer);
      view.setUint32(offset, value, true);
      if (offset === 72) view.setUint32(68, 0, true);
      expect((await failure(readMsg(hostile))).message).toBe(damaged);
    }
  });

  it('decodes HTML in the code page the message names', () => {
    expect(decodeCodePage(latin1('caf\u00e9'), 1252)).toBe('café');
    expect(decodeCodePage(Uint8Array.from([0x93, 0xfa]), 932)).toBe('日');
    expect(decodeCodePage(bytes('naïve'), undefined)).toBe('naïve');
    expect(decodeCodePage(bytes('naïve'), 99999)).toBe('naïve');
  });
});

describe('formatAddress', () => {
  it('writes addresses as mail programs do', () => {
    expect(formatAddress({ name: 'Ana', address: 'ana@example.com' })).toBe(
      'Ana <ana@example.com>',
    );
    expect(formatAddress({ name: '', address: 'ana@example.com' })).toBe('ana@example.com');
    expect(formatAddress({ name: 'Only Name', address: '' })).toBe('Only Name');
    expect(formatAddress({ name: 'Say "hi"', address: 'x@y' })).toBe('"Say \\"hi\\"" <x@y>');
  });
});

describe('viewer helpers', () => {
  it('lists the key headers in reading order, leaving out the missing ones', async () => {
    const message = await readEml(
      crlf([
        'Date: Tue, 3 Nov 2026 09:12:44 +0100',
        'To: Bo <bo@example.org>, kim@example.net',
        'From: Ana <ana@example.com>',
        'Sender: Assistant <pa@example.com>',
        'Reply-To: desk@example.com',
        'Subject: x',
        '',
        'Hi',
      ]),
    );
    expect(keyHeaders(message)).toEqual([
      { field: 'from', value: 'Ana <ana@example.com>' },
      { field: 'sender', value: 'Assistant <pa@example.com>' },
      { field: 'reply-to', value: 'desk@example.com' },
      { field: 'to', value: 'Bo <bo@example.org>, kim@example.net' },
      { field: 'date', value: 'Tue, 3 Nov 2026 09:12:44 +0100' },
    ]);
    expect(headerLines(message).split('\n')[0]).toBe('Date: Tue, 3 Nov 2026 09:12:44 +0100');
  });

  it('prefers the plain text, then the HTML', async () => {
    const base = await readEml(crlf([...HEADERS, '', 'Hi']));
    expect(preferredBody(base)).toBe('text');
    expect(preferredBody({ ...base, text: '  ', html: '<p>x</p>' })).toBe('html');
    expect(preferredBody({ ...base, text: null, html: null })).toBe('none');
    expect(preferredBody({ ...base, text: '\n', html: null })).toBe('text');
  });

  it('lists each buffer behind the files once', async () => {
    const message = await readMsg(
      await buildMsg({
        html: '<img src="cid:a">',
        attachments: [
          { name: 'a.png', type: 'image/png', bytes: new Uint8Array([1]), contentId: 'a' },
          { name: 'b.txt', bytes: bytes('b') },
        ],
      }),
    );
    const buffers = messageBuffers(message);
    expect(buffers).toHaveLength(2);
    expect(new Set(buffers).size).toBe(2);
  });

  it('checks a size against the message limit', () => {
    expect(() => checkMessageSize(100 * 1024 * 1024)).not.toThrow();
    expect(() => checkMessageSize(200 * 1024 * 1024)).toThrow(
      'This message is 200 MB. One message can be at most 100 MB.',
    );
  });
});

describe('review: known answers', () => {
  const plain = (charset: string, body: number[]) =>
    readEml(
      new Uint8Array([
        ...crlf(['From: a@x.example', `Content-Type: text/plain; charset=${charset}`, '', '']),
        ...body,
      ]),
    );

  it('decodes windows-1252, iso-8859-15, iso-2022-jp and gb18030, and falls back on an unknown charset', async () => {
    expect((await plain('windows-1252', [...latin1('\u0093q\u0094 \u0080 café')])).text).toBe(
      '“q” € café\n',
    );
    expect((await plain('iso-8859-15', [0xa4])).text).toBe('€\n');
    expect(
      (await plain('iso-2022-jp', [...latin1('\u001b$B$3$s$K$A$O\u001b(B')])).text?.trim(),
    ).toBe('こんにちは');
    expect((await plain('gb18030', [0xc4, 0xe3, 0xba, 0xc3])).text?.trim()).toBe('你好');
    // An unknown charset is read as Latin-1, so every byte still shows.
    expect((await plain('x-unknown', [...latin1('café')])).text?.trim()).toBe('café');
  });

  it('reads nested parts, soft line breaks, RFC 2231 names and adjacent encoded words', async () => {
    const message = await readEml(
      crlf([
        'From: =?iso-8859-1?Q?Andr=E9?= <a@x.example>',
        'To: =?UTF-8?B?w4lsb2RpZQ==?= =?UTF-8?B?IE0u?= <e@x.example>',
        'Subject: =?utf-8?q?Part_one?=',
        '  =?utf-8?q?_and_two?=',
        'Subject: a second subject',
        'Content-Type: multipart/mixed; boundary=M',
        '',
        '--M',
        'Content-Type: multipart/related; boundary=R',
        '',
        '--R',
        'Content-Type: multipart/alternative; boundary=A',
        '',
        '--A',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: quoted-printable',
        '',
        'caf=C3=A9 soft=',
        'break',
        '--A',
        'Content-Type: text/html',
        'Content-Transfer-Encoding: base64',
        '',
        'PGI+aGk8L2I+',
        '--A--',
        '--R--',
        '--M',
        'Content-Type: application/pdf; name*0="lo"; name*1="ng.pdf"',
        "Content-Disposition: attachment; filename*=utf-8'en'%E2%82%AC%20rate.pdf",
        'Content-Transfer-Encoding: base64',
        '',
        'JVBERi0=',
        '--M',
        'Content-Type: message/rfc822',
        '',
        'From: inner@x.example',
        'Subject: Inner',
        '',
        'inner body',
        '--M--',
        '',
      ]),
    );
    expect(message.from).toEqual([{ name: 'André', address: 'a@x.example' }]);
    expect(message.to).toEqual([{ name: 'Élodie M.', address: 'e@x.example' }]);
    expect(message.subject).toBe('Part one and two');
    expect(message.headers.filter((header) => header.name === 'Subject')).toHaveLength(2);
    expect(message.text).toBe('café softbreak');
    expect(message.html).toBe('<b>hi</b>');
    expect(message.attachments.map((file) => [file.name, file.type, file.message])).toEqual([
      ['€ rate.pdf', 'application/pdf', false],
      ['attachment-2.eml', 'message/rfc822', true],
    ]);
  });

  it('reads bare LF line breaks and a message with no blank line after its headers', async () => {
    const lf = await readEml(bytes('From: a@x.example\nSubject: lf\n\nhello lf\n'));
    expect([lf.subject, lf.text]).toEqual(['lf', 'hello lf\n']);
    const headersOnly = await readEml(bytes('From: a@x.example\r\nSubject: only headers'));
    expect([headersOnly.subject, headersOnly.text ?? null]).toEqual(['only headers', null]);
  });

  it('refuses, in words, a text that merely starts with "From "', async () => {
    const text = bytes('From the desk of Ann\nhello\n');
    expect(detectEmailFile(text)).toBe('mbox');
    const entries = await scanMailbox(async (start, end) => text.subarray(start, end), text.length);
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(
      (await failure(readMailboxMessage(text.subarray(entry?.start, entry?.end)))).message,
    ).toBe('That is not an email file.');
  });

  it('keeps the HTML of an .msg and of a mailbox message exactly as written, for the sanitiser', async () => {
    const hostile =
      '<p class="fixed inset-0">x</p><script>alert(1)</script><img src="https://t.example/p.gif">';
    const msg = await readMsg(await buildMsg({ subject: 's', html: hostile }));
    expect(msg.html).toBe(hostile);
    const mailbox = bytes(
      `From a Tue Nov  3 08:12:44 2026\nFrom: a@x.example\nContent-Type: text/html\n\n${hostile}\n>From quoted\n`,
    );
    const [entry] = await scanMailbox(
      async (start, end) => mailbox.subarray(start, end),
      mailbox.length,
    );
    const message = await readMailboxMessage(mailbox.subarray(entry?.start, entry?.end));
    expect(message.html).toBe(`${hostile}\nFrom quoted\n`);
  });
});

describe('writeCompoundFile', () => {
  it('writes a version 3 compound file that the .msg reader reads back, small and large streams alike', async () => {
    const file = writeCompoundFile([{ name: 'Root Entry', kind: 'root' }]);
    const view = new DataView(file.buffer);
    expect([...file.subarray(0, 8)]).toEqual([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect([view.getUint16(26, true), view.getUint16(28, true), view.getUint16(30, true)]).toEqual([
      3, 0xfffe, 9,
    ]);
    expect(view.getUint32(56, true)).toBe(4096);
    expect(file.length % 512).toBe(0);

    // Either side of the 4,096-byte mini stream cutoff, and enough siblings for a deep tree.
    const sizes = [1, 63, 64, 65, 4095, 4096, 4097, 9000];
    const message = await readMsg(
      await buildMsg({
        subject: 'Sizes',
        text: 'z'.repeat(3000),
        attachments: sizes.map((size, index) => ({
          name: `part-${index}.bin`,
          bytes: Uint8Array.from({ length: size }, (_, at) => (at * 7 + index) & 0xff),
        })),
      }),
    );
    expect(message.subject).toBe('Sizes');
    expect(message.text).toBe('z'.repeat(3000));
    expect(message.attachments.map((file) => file.size)).toEqual(sizes);
    message.attachments.forEach((file, index) =>
      expect(file.bytes.every((byte, at) => byte === ((at * 7 + index) & 0xff))).toBe(true),
    );
    expect(() => writeCompoundFile([{ name: 'x'.repeat(32), kind: 'root' }])).toThrow();
  });
});
