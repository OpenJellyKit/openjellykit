import { domainToASCII, domainToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';
import { convertNames, describeResult, splitHost } from './logic';
import { s } from './strings';

const toAscii = (input: string) => convertNames(input, { direction: 'to-ascii' });
const toUnicode = (input: string) => convertNames(input, { direction: 'to-unicode' });

describe('to Punycode', () => {
  it('matches published and independently computed encodings', async () => {
    const names = [
      'münchen.de',
      'bücher.example',
      '例え.テスト',
      'пример.рф',
      'i❤.ws',
      'مثال.إختبار',
      'בדיקה.example',
      'ελληνικά.gr',
      '😀.example',
      '𝄞music.example',
    ];
    const result = await toAscii(names.join('\n'));
    // Node's own IDNA implementation is a second, independent encoder for these names.
    expect(result.output.split('\n')).toEqual(names.map((name) => domainToASCII(name)));
    expect(result.output.split('\n').slice(0, 3)).toEqual([
      'xn--mnchen-3ya.de',
      'xn--bcher-kva.example',
      'xn--r8jz45g.xn--zckzah',
    ]);
    expect(result.converted).toBe(names.length);
    expect(result.issues).toEqual([]);
  });

  it('lower-cases and NFC-normalises before encoding', async () => {
    expect((await toAscii('MÜNCHEN.DE')).output).toBe('xn--mnchen-3ya.de');
    // "u" followed by a combining diaeresis is composed to "ü" first.
    expect((await toAscii('münchen.de')).output).toBe('xn--mnchen-3ya.de');
    expect((await toAscii('ПРИМЕР.РФ')).output).toBe('xn--e1afmkfd.xn--p1ai');
  });

  it('treats the Unicode full stops as dots', async () => {
    expect((await toAscii('例え。テスト')).output).toBe('xn--r8jz45g.xn--zckzah');
    expect((await toAscii('münchen．de')).output).toBe('xn--mnchen-3ya.de');
  });

  it('keeps a trailing dot', async () => {
    expect((await toAscii('münchen.de.')).output).toBe('xn--mnchen-3ya.de.');
  });

  it('converts only the host of a web address', async () => {
    expect((await toAscii('https://user:pw@Bücher.example:8443/Straße?q=ä#frag')).output).toBe(
      'https://user:pw@xn--bcher-kva.example:8443/Straße?q=ä#frag',
    );
    expect((await toAscii('http://[2001:db8::1]:80/ü')).output).toBe('http://[2001:db8::1]:80/ü');
  });

  it('converts only the domain of an e-mail address', async () => {
    expect((await toAscii('jürgen@münchen.de')).output).toBe('jürgen@xn--mnchen-3ya.de');
    expect((await toAscii('mailto:anna@例え.テスト')).output).toBe(
      'mailto:anna@xn--r8jz45g.xn--zckzah',
    );
  });

  it('counts names already in ASCII as unchanged', async () => {
    const result = await toAscii('example.com\nxn--mnchen-3ya.de\n192.168.0.1');
    expect(result.output).toBe('example.com\nxn--mnchen-3ya.de\n192.168.0.1');
    expect(result.converted).toBe(0);
    expect(result.unchanged).toBe(3);
  });
});

describe('to Unicode', () => {
  it('decodes every xn-- label and leaves the others', async () => {
    const names = [
      'xn--mnchen-3ya.de',
      'xn--r8jz45g.xn--zckzah',
      'xn--i-7iq.ws',
      'xn--e1afmkfd.xn--p1ai',
    ];
    const result = await toUnicode(names.join('\n'));
    expect(result.output.split('\n')).toEqual(names.map((name) => domainToUnicode(name)));
    expect(result.output.split('\n')[0]).toBe('münchen.de');
  });

  it('reads the xn-- prefix and the encoding in any case', async () => {
    expect((await toUnicode('XN--MNCHEN-3YA.DE')).output).toBe('münchen.DE');
  });

  it('decodes right-to-left labels to their characters in logical order', async () => {
    const result = await toUnicode('xn--mgbh0fb.xn--kgbechtv');
    expect(result.output).toBe('مثال.إختبار');
  });

  it('converts the host of a web address and an e-mail address', async () => {
    expect((await toUnicode('https://xn--bcher-kva.example/a?b')).output).toBe(
      'https://bücher.example/a?b',
    );
    expect((await toUnicode('a@xn--mnchen-3ya.de')).output).toBe('a@münchen.de');
  });

  it('round-trips with the other direction', async () => {
    const names = 'münchen.de\n例え.テスト\ni❤.ws\nελληνικά.gr.';
    const ascii = await toAscii(names);
    expect((await toUnicode(ascii.output)).output).toBe(names);
  });
});

describe('problems', () => {
  it('reports invalid xn-- labels and still converts the other lines', async () => {
    const result = await toUnicode(
      'xn--mnchen-3ya.de\nxn--zz!.com\nxn--a.example\nxn--mnchen-3y.de\nxn--99999999999.de',
    );
    const lines = result.output.split('\n');
    expect(lines[0]).toBe('münchen.de');
    expect(lines[1]).toBe('xn--zz!.com');
    expect(lines[2]).toBe('xn--a.example');
    expect(result.issues.map((issue) => issue.message)).toEqual([
      s.invalidPunycode(2, 'xn--zz!'),
      s.notALabel(3, 'xn--a'),
      s.invalidPunycode(4, 'xn--mnchen-3y'),
      s.invalidPunycode(5, 'xn--99999999999'),
    ]);
    expect(result.converted).toBe(1);
  });

  it('refuses an xn-- label that hides plain ASCII', async () => {
    const result = await toUnicode('xn--abc-.com');
    expect(result.output).toBe('xn--abc-.com');
    expect(result.issues[0]?.message).toBe(s.notInternational(1, 'xn--abc-'));
  });

  it('refuses characters a domain name cannot hold, and empty labels', async () => {
    const result = await toAscii('foo bar.com\nmünchen..de\n.example\nmün\u00a0chen.de');
    expect(result.output).toBe('foo bar.com\nmünchen..de\n.example\nmün\u00a0chen.de');
    expect(result.issues.map((issue) => issue.message)).toEqual([
      s.badCharacter(1, ' '),
      s.emptyLabel(2),
      s.emptyLabel(3),
      s.badCharacter(4, '\u00a0'),
    ]);
  });

  it('accepts a wildcard as the leftmost label only', async () => {
    const result = await toAscii('*.b\u00fccher.de\nwww.*.b\u00fccher.de\n*');
    expect(result.output).toBe('*.xn--bcher-kva.de\nwww.*.b\u00fccher.de\n*');
    expect(result.issues.map((issue) => issue.message)).toEqual([
      s.badCharacter(2, '*'),
      s.badCharacter(3, '*'),
    ]);
    expect((await toUnicode('*.xn--bcher-kva.de')).output).toBe('*.b\u00fccher.de');
  });

  it('warns about a label over 63 octets but still converts it', async () => {
    const label = 'ü'.repeat(60);
    const result = await toAscii(`${label}.de`);
    expect(result.output.split('.')[0]?.startsWith('xn--')).toBe(true);
    const asciiLabel = result.output.split('.')[0] ?? '';
    expect(asciiLabel.length).toBeGreaterThan(63);
    expect(result.issues.map((issue) => issue.message)).toEqual([
      s.labelTooLong(1, asciiLabel, asciiLabel.length),
    ]);
    expect(result.converted).toBe(1);
  });

  it('accepts a 63-octet label and warns about a name over 253 octets', async () => {
    const label63 = 'a'.repeat(63);
    expect((await toAscii(`${label63}.de`)).issues).toEqual([]);
    const name = Array.from({ length: 4 }, () => label63).join('.') + '.de'; // 4×63 + 3 + 3 = 258
    const result = await toAscii(name);
    expect(result.issues.map((issue) => issue.message)).toEqual([s.nameTooLong(1, 258)]);
    const exact = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
    expect(exact.length).toBe(253);
    expect((await toAscii(exact)).issues).toEqual([]);
  });

  it('leaves a label longer than any name as it was, quickly', async () => {
    // Punycode is quadratic in a label's length: one long pasted line once froze the page.
    let long = '';
    for (let i = 0; i < 80_000; i++) long += String.fromCodePoint(0x4e00 + (i % 20_000));
    const ace = `xn--${'a'.repeat(300)}-b`;
    const started = performance.now();
    const result = await toAscii(`${long}.cn\nmünchen.de`);
    const back = await toUnicode(`${ace}.cn`);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(result.output).toBe(`${long}.cn\nxn--mnchen-3ya.de`);
    expect(result.issues.map((issue) => issue.message)).toEqual([s.labelFarTooLong(1, 80_000)]);
    expect(back.output).toBe(`${ace}.cn`);
    expect(back.issues.map((issue) => issue.message)).toEqual([s.labelFarTooLong(1, ace.length)]);
    // 253 characters is still converted, and flagged as over 63.
    const most = `${'ü'.repeat(253)}.de`;
    expect((await toAscii(most)).converted).toBe(1);
  }, 120_000);
});

describe('input shape', () => {
  it('gives empty output for empty or blank input', async () => {
    expect((await toAscii('')).output).toBe('');
    expect((await toAscii('  \n\t\n')).output).toBe('');
  });

  it('trims each line, keeps blank lines between names and accepts CRLF', async () => {
    const result = await toAscii('  münchen.de  \r\n\r\nbücher.example\r\n');
    expect(result.output).toBe('xn--mnchen-3ya.de\n\nxn--bcher-kva.example');
  });

  it('handles many names at once', async () => {
    const names = Array.from({ length: 20_000 }, (_, i) => `bücher${i}.example`);
    const result = await toAscii(names.join('\n'));
    expect(result.converted).toBe(20_000);
    expect(result.output.split('\n')[19_999]).toBe(domainToASCII('bücher19999.example'));
  });

  it('is not confused by hostile-looking text', async () => {
    const result = await toAscii('__proto__.example\nconstructor@münchen.de');
    expect(result.output).toBe('__proto__.example\nconstructor@xn--mnchen-3ya.de');
  });
});

describe('splitHost', () => {
  it('separates scheme, user, host, port and path', () => {
    expect(splitHost('https://u@host.example:8080/p?q#f')).toEqual({
      before: 'https://u@',
      host: 'host.example',
      after: ':8080/p?q#f',
    });
    expect(splitHost('host.example/path')).toEqual({
      before: '',
      host: 'host.example',
      after: '/path',
    });
  });
});

describe('describeResult', () => {
  it('summarises and lists at most six problems', async () => {
    const bad = Array.from({ length: 8 }, () => 'xn--zz!.com').join('\n');
    const result = await toUnicode(`xn--mnchen-3ya.de\nexample.com\n${bad}`);
    const notice = describeResult(result);
    expect(notice.tone).toBe('warn');
    expect(notice.text.startsWith(s.summary(1, 1))).toBe(true);
    expect(notice.text.endsWith(s.andMore(2))).toBe(true);
    expect(describeResult(await toAscii('münchen.de')).tone).toBe('ok');
  });
});
