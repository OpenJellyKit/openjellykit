import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import {
  decodeEncodedWords,
  formatDelay,
  formatUtc,
  inspectHeaders,
  parseAuthResults,
  parseDkimSignature,
  parseHeaderBlock,
  parseMailDate,
  parseReceived,
} from './logic';
import { s } from './strings';

function notes(readout: Readout): string[] {
  return readout.sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
}

function stat(readout: Readout, label: string): string | undefined {
  const stats = readout.sections.find((section) => section.kind === 'stats');
  return stats?.kind === 'stats' ? stats.stats.find((st) => st.label === label)?.value : undefined;
}

function table(readout: Readout, title: string): string[][] {
  const found = readout.sections.find(
    (section) => section.kind === 'table' && section.title === title,
  );
  return found?.kind === 'table' ? found.rows : [];
}

describe('parseMailDate', () => {
  it('matches Date.UTC for the RFC 5322 forms', () => {
    expect(parseMailDate('Tue, 3 Nov 2026 09:02:03 +0000')).toBe(Date.UTC(2026, 10, 3, 9, 2, 3));
    expect(parseMailDate('Tue, 03 Nov 2026 01:02:08 -0800 (PST)')).toBe(
      Date.UTC(2026, 10, 3, 9, 2, 8),
    );
    expect(parseMailDate('3 Nov 2026 14:32 +0530')).toBe(Date.UTC(2026, 10, 3, 9, 2, 0));
    expect(parseMailDate('Thu, 1 Jan 70 00:00:00 GMT')).toBe(0);
    expect(parseMailDate('Mon, 2 Mar 26 10:00:00 EST')).toBe(Date.UTC(2026, 2, 2, 15, 0, 0));
    expect(parseMailDate('Sat, 31 Dec 2016 23:59:60 +0000')).toBe(
      Date.UTC(2016, 11, 31, 23, 59, 59),
    );
  });

  it('returns null for what is not a date', () => {
    expect(parseMailDate('')).toBeNull();
    expect(parseMailDate('yesterday')).toBeNull();
    expect(parseMailDate('3 Foo 2026 10:00:00 +0000')).toBeNull();
    expect(parseMailDate('32 Jan 2026 10:00:00 +0000')).toBeNull();
  });
});

describe('formatting', () => {
  it('formats times and delays', () => {
    expect(formatUtc(Date.UTC(2026, 0, 5, 7, 8, 9))).toBe('2026-01-05 07:08:09');
    expect(formatDelay(0)).toBe(s.seconds(0));
    expect(formatDelay(59_400)).toBe(s.seconds(59));
    expect(formatDelay(65_000)).toBe(s.minutes(1, 5));
    expect(formatDelay(3 * 3600_000 + 120_000)).toBe(s.hours(3, 2));
    expect(formatDelay(2 * 86_400_000 + 3600_000)).toBe(s.days(2, 1));
    expect(formatDelay(-5000)).toBe(s.negative(s.seconds(5)));
  });
});

describe('parseHeaderBlock', () => {
  it('unfolds lines, stops at the body and skips an mbox line', () => {
    const headers = parseHeaderBlock(
      'From bob@example.org Tue Nov  3 09:00:00 2026\r\nSubject: one\r\n two\r\nX-A:b\r\n\r\nBody: not a header',
    );
    expect(headers).toEqual([
      { name: 'Subject', value: 'one two' },
      { name: 'X-A', value: 'b' },
    ]);
  });

  it('ignores blank lines before the headers', () => {
    expect(parseHeaderBlock('\n\n  \nTo: a@b.c')).toEqual([{ name: 'To', value: 'a@b.c' }]);
  });
});

describe('parseReceived', () => {
  it('reads from, by, with, the IP and the time', () => {
    expect(
      parseReceived(
        'from mail.example.org (mail.example.org. [192.0.2.10]) by mx.example.net with ESMTPS id a1 for <d@example.net> (version=TLS1_3); Tue, 03 Nov 2026 01:02:08 -0800 (PST)',
      ),
    ).toEqual({
      from: 'mail.example.org [192.0.2.10]',
      by: 'mx.example.net',
      with: 'ESMTPS',
      time: Date.UTC(2026, 10, 3, 9, 2, 8),
    });
  });

  it('reads IPv6 and copes with missing parts', () => {
    expect(
      parseReceived('from x (y [IPv6:2001:db8::1]) by z; 3 Nov 2026 09:00:00 +0000').from,
    ).toBe('x [2001:db8::1]');
    expect(parseReceived('by mx (envelope-from <a@b.c>) with LMTP')).toEqual({
      by: 'mx',
      with: 'LMTP',
      time: null,
    });
  });

  it('does not take a "from" inside a comment for the sending host', () => {
    expect(
      parseReceived(
        'by mail.example.org (Postfix, from userid 1000) id 4F2A1; Tue, 3 Nov 2026 09:00:00 +0000',
      ),
    ).toEqual({ by: 'mail.example.org', time: Date.UTC(2026, 10, 3, 9, 0, 0) });
  });
});

describe('authentication', () => {
  it('parses Authentication-Results, ignoring comments', () => {
    expect(
      parseAuthResults(
        'mx.example.net; dkim=pass header.i=@example.org; spf=softfail (mx: domain of a@b does not designate 1.2.3.4) smtp.mailfrom=a@b; dmarc=fail (p=REJECT) header.from=b',
      ),
    ).toEqual([
      { source: 'mx.example.net', method: 'dkim', result: 'pass', detail: 'header.i=@example.org' },
      { source: 'mx.example.net', method: 'spf', result: 'softfail', detail: 'smtp.mailfrom=a@b' },
      { source: 'mx.example.net', method: 'dmarc', result: 'fail', detail: 'header.from=b' },
    ]);
    expect(parseAuthResults('i=2; mx.example.net; spf=pass', true)[0]?.source).toBe(
      s.arcSource('2', 'mx.example.net'),
    );
    expect(parseAuthResults('mx.example.net; none')).toEqual([]);
  });

  it('reads the tags of a DKIM signature', () => {
    expect(parseDkimSignature('v=1; a=rsa-sha256; d=example.org;\n s=sel 1; b=abc')).toEqual({
      domain: 'example.org',
      selector: 'sel1',
      algorithm: 'rsa-sha256',
    });
  });
});

describe('decodeEncodedWords', () => {
  it('decodes B and Q words in UTF-8 and Latin-1, joining adjacent words', () => {
    expect(decodeEncodedWords('=?UTF-8?B?WW91ciBOb3ZlbWJlciDimJUgdXBkYXRl?=')).toBe(
      'Your November ☕ update',
    );
    expect(decodeEncodedWords('=?UTF-8?Q?Caf=C3=A9_Weekly?= <a@b.c>')).toBe('Café Weekly <a@b.c>');
    expect(decodeEncodedWords('=?ISO-8859-1?Q?Fran=E7ois?=')).toBe('François');
    expect(decodeEncodedWords('=?utf-8?b?5pel5pys?= =?utf-8?b?6Kqe?=')).toBe('日本語');
  });

  it('leaves broken or unknown words as they are', () => {
    expect(decodeEncodedWords('=?x-made-up?B?QQ==?=')).toBe('=?x-made-up?B?QQ==?=');
    expect(decodeEncodedWords('plain text')).toBe('plain text');
  });
});

describe('inspectHeaders', () => {
  it('traces the sample from sender to inbox', () => {
    const readout = inspectHeaders(s.sample);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summary(3, s.seconds(12)) });
    expect(stat(readout, s.spf)).toBe('pass');
    expect(stat(readout, s.dkim)).toBe('pass');
    expect(stat(readout, s.dmarc)).toBe('pass');
    const route = table(readout, s.route);
    expect(route.map((row) => [row[1], row[2], row[5]])).toEqual([
      ['app-07.internal.example.org [10.4.0.7]', 'mail.example.org', s.seconds(1)],
      ['mail.example.org [192.0.2.10]', 'mx.example.net', s.seconds(10)],
      ['', '2002:a05:7300:1234', s.seconds(1)],
    ]);
    expect(notes(readout)).toContain(s.authPassed);
    // The bounce address is on a subdomain of the sender's, so it is not remarked on.
    expect(notes(readout)).toEqual([s.authPassed, s.trustNote]);
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.find((r) => r.label === s.subject)?.value).toBe(
      'Your November ☕ update',
    );
    expect(table(readout, s.signaturesTitle)).toEqual([['example.org', 'mail2026', 'rsa-sha256']]);
  });

  it('warns about failures, a foreign Reply-To and skewed clocks', () => {
    const text = [
      'Received: from b by c; Tue, 3 Nov 2026 09:00:00 +0000',
      'Received: from a by b; Tue, 3 Nov 2026 09:05:00 +0000',
      'Authentication-Results: mx.c; spf=fail smtp.mailfrom=x@bank.example; dkim=none; dmarc=fail',
      'Authentication-Results: forged.example; spf=pass; dkim=pass; dmarc=pass',
      'From: "Bank" <alerts@bank.example>',
      'Reply-To: help@elsewhere.example',
      'Date: Tue, 3 Nov 2026 08:59:00 +0000',
    ].join('\n');
    const readout = inspectHeaders(text);
    expect(readout.summary?.tone).toBe('danger');
    expect(stat(readout, s.spf)).toBe('fail');
    expect(stat(readout, s.dkim)).toBe('none');
    expect(notes(readout)).toEqual(
      expect.arrayContaining([
        s.authFailed('SPF, DMARC'),
        s.clockSkew,
        s.replyToDiffers('elsewhere.example', 'bank.example'),
      ]),
    );
    expect(table(readout, s.route).map((row) => row[5])).toEqual([
      s.minutes(6, 0),
      s.negative(s.minutes(5, 0)),
    ]);
  });

  it('counts DKIM as passed when any signature checked by the receiver passed', () => {
    const readout = inspectHeaders(
      [
        'Authentication-Results: mx.example.net; dkim=fail header.i=@list.example; dkim=pass header.i=@example.org; spf=pass; dmarc=pass',
        'From: a@example.org',
      ].join('\n'),
    );
    expect(stat(readout, s.dkim)).toBe('pass');
    expect(notes(readout)).toContain(s.authPassed);
    expect(readout.summary?.tone).toBe('ok');
  });

  it('treats a subdomain as the same sender', () => {
    const readout = inspectHeaders(
      'From: a@example.org\nReturn-Path: <b@bounce.example.org>\nReply-To: c@EXAMPLE.org',
    );
    expect(notes(readout)).toEqual([s.noHops]);
    expect(stat(readout, s.spf)).toBe(s.notChecked);
    expect(readout.summary?.text).toBe(s.summaryNoTime(0));
  });

  it('uses Received-SPF when there is no Authentication-Results', () => {
    const readout = inspectHeaders(
      'Received-SPF: Softfail (domain does not designate) client-ip=1.2.3.4\nFrom: a@b.c',
    );
    expect(stat(readout, s.spf)).toBe('softfail');
    expect(notes(readout)).toContain(s.authWeak('SPF'));
  });

  it('notes a partly read file', () => {
    expect(notes(inspectHeaders('From: a@b.c', true))).toContain(s.partialFile);
  });

  it('handles hostile and huge input', () => {
    const many = `${'Received: from x by y; Tue, 3 Nov 2026 09:00:00 +0000\n'.repeat(5000)}From: a@b.c\n`;
    const started = Date.now();
    expect(table(inspectHeaders(many), s.route)).toHaveLength(5000);
    expect(Date.now() - started).toBeLessThan(3000);
    const nested = `Received: from a ${'('.repeat(10_000)} by b; 3 Nov 2026 09:00:00 +0000\nFrom: a@b.c`;
    expect(() => inspectHeaders(nested)).not.toThrow();
    expect(inspectHeaders('__proto__: x\nFrom: a@b.c').sections.length).toBeGreaterThan(0);
  });

  it('refuses empty input and text that is not headers', () => {
    expect(() => inspectHeaders(' \n')).toThrow(new ToolError(s.empty));
    expect(() => inspectHeaders('Dear customer, please log in')).toThrow(
      new ToolError(s.noHeaders),
    );
  });
});
