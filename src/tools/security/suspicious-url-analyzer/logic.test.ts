import { describe, expect, it, vi } from 'vitest';
import {
  analysisReadout,
  analyzeUrl,
  estimateSite,
  lookalike,
  mixedScripts,
  visible,
  type FindingId,
} from './logic';
import { s } from './strings';

const ids = async (text: string): Promise<FindingId[]> =>
  (await analyzeUrl(text)).findings.map((finding) => finding.id);

const finding = async (text: string, id: FindingId) =>
  (await analyzeUrl(text)).findings.find((item) => item.id === id);

describe('ordinary links', () => {
  it('finds nothing in a plain https link', async () => {
    const analysis = await analyzeUrl('https://www.example.com/account/settings?tab=2');
    expect(analysis.findings).toEqual([]);
    expect(analysis.host).toBe('www.example.com');
    expect(analysis.site).toBe('example.com');
    expect(analysis.subdomains).toEqual(['www']);
    expect(analysis.rest).toBe('/account/settings?tab=2');
    const readout = analysisReadout(analysis);
    expect(readout.summary).toEqual({ tone: 'info', text: s.noSigns });
    expect(JSON.stringify(readout)).toContain('cannot know who runs a site');
  });

  it('estimates the site under second-level names', async () => {
    expect((await analyzeUrl('https://shop.example.co.uk/')).site).toBe('example.co.uk');
    expect((await analyzeUrl('https://example.com.au')).site).toBe('example.com.au');
    expect((await analyzeUrl('https://a.b.example.de')).site).toBe('example.de');
    expect(estimateSite(['localhost'])).toBe(0);
    expect(estimateSite(['example', 'com'])).toBe(0);
  });

  it('reads text without a scheme as an https address, and says so', async () => {
    const analysis = await analyzeUrl('example.com/login');
    expect(analysis.findings.map((item) => item.id)).toEqual(['noScheme']);
    expect(analysis.host).toBe('example.com');
    expect(analysisReadout(analysis).summary?.text).toBe(s.onlyNotes);
    expect((await analyzeUrl('//example.com/x')).host).toBe('example.com');
    expect(await ids('example.com:8443/x')).toEqual(['port', 'noScheme']);
    expect(await ids('localhost:3000')).toEqual(['port', 'noScheme']);
  });

  it('trims surrounding whitespace and refuses empty or unreadable text', async () => {
    expect((await analyzeUrl('  \n https://example.com \t')).input).toBe('https://example.com');
    await expect(analyzeUrl('')).rejects.toThrow('Paste a link to check.');
    await expect(analyzeUrl(' \n\t ')).rejects.toThrow('Paste a link to check.');
    await expect(analyzeUrl('hello world, not a link')).rejects.toThrow(
      'This cannot be read as a link.',
    );
    await expect(analyzeUrl('https://exa mple.com')).rejects.toThrow('cannot be read as a link');
    await expect(analyzeUrl('http://[::1')).rejects.toThrow('cannot be read as a link');
    // Every browser must agree, including engines that would encode these.
    for (const text of [
      'not a link at all',
      'https://a<b>.com/',
      'https://exa^mple.com',
      'https:///',
    ]) {
      await expect(analyzeUrl(text)).rejects.toThrow('cannot be read as a link');
    }
  });
});

describe('schemes', () => {
  it('flags script, data and file links and stops there', async () => {
    expect(await ids('javascript:alert(document.cookie)')).toEqual(['scriptScheme']);
    expect(await ids('JavaScript:void(0)')).toEqual(['scriptScheme']);
    expect(await ids('vbscript:msgbox(1)')).toEqual(['scriptScheme']);
    expect(await ids('data:text/html;base64,PHNjcmlwdD4=')).toEqual(['dataScheme']);
    expect(await ids('file:///C:/Users/me/invoice.pdf')).toEqual(['fileScheme']);
    const script = await analyzeUrl('javascript:alert(1)');
    expect(script.host).toBeNull();
    expect(analysisReadout(script).summary).toEqual({
      tone: 'danger',
      text: '1 warning sign found, 1 of them serious.',
    });
  });

  it('sees a script scheme split by a line break or tab, as browsers read it', async () => {
    expect(await ids('java\nscript:alert(1)')).toEqual(['scriptScheme', 'breaks']);
    expect(await ids('java\tscript:alert(1)')).toEqual(['scriptScheme', 'breaks']);
  });

  it('notes other schemes without judging them', async () => {
    expect(await ids('mailto:someone@example.com')).toEqual(['otherScheme']);
    expect((await finding('tel:+15551234567', 'otherScheme'))?.detail).toContain('the tel: scheme');
  });

  it('flags unencrypted http, ws and ftp', async () => {
    expect(await ids('http://example.com/')).toEqual(['plainHttp']);
    expect(await ids('ftp://example.com/file.txt')).toEqual(['plainHttp']);
    expect(await ids('ws://example.com/socket')).toEqual(['plainHttp']);
    expect(await ids('wss://example.com/socket')).toEqual([]);
  });
});

describe('the host', () => {
  it('flags text before @ and names the real host', async () => {
    const item = await finding('https://www.example.com@evil.example.net/login', 'userinfo');
    expect(item?.severity).toBe('high');
    expect(item?.detail).toContain('“www.example.com” is ignored');
    expect(item?.detail).toContain('really goes to evil.example.net');
    expect(await ids('https://user:secret@example.com/')).toEqual(['userinfo']);
    // The last @ decides, as in browsers.
    expect((await analyzeUrl('https://a@b@example.org/')).host).toBe('example.org');
  });

  it('flags a dotted IPv4 host, saying when it is a local address', async () => {
    expect((await finding('http://203.0.113.9/login', 'ipHost'))?.detail).toContain(
      'numeric address 203.0.113.9 (',
    );
    expect((await finding('https://8.8.8.8/', 'ipHost'))?.detail).toBe(s.ipHostDetail('8.8.8.8'));
    expect((await finding('https://192.168.1.1/admin', 'ipHost'))?.detail).toContain(
      '192.168.1.1 (Private',
    );
    expect((await finding('https://127.0.0.1:8080/', 'ipHost'))?.detail).toContain('Loopback');
  });

  it('recognises integer, hex, octal and shortened IPv4 forms', async () => {
    const integer = await finding('http://2130706433/', 'ipDisguised');
    expect(integer?.detail).toBe(s.ipDisguisedDetail('2130706433', s.formInteger, '127.0.0.1'));
    expect((await finding('http://0x7f000001/', 'ipDisguised'))?.detail).toContain(
      'written in hexadecimal',
    );
    expect((await finding('http://0x7f.0.0.1/', 'ipDisguised'))?.detail).toContain('hexadecimal');
    expect((await finding('http://0177.0.0.01/', 'ipDisguised'))?.detail).toContain('octal parts');
    expect((await finding('http://127.1/', 'ipDisguised'))?.detail).toContain(
      'fewer than four parts',
    );
    expect(await ids('http://3627734734/')).toEqual(['ipDisguised', 'plainHttp']);
  });

  it('flags IPv6 hosts and reads past a zone id', async () => {
    expect(await ids('https://[2001:db8::1]/')).toEqual(['ipv6Host']);
    const zoned = await analyzeUrl('http://[fe80::1%25eth0]:8080/');
    expect(zoned.findings.map((item) => item.id)).toEqual([
      'plainHttp',
      'zoneId',
      'port',
      'ipv6Host',
    ]);
    expect(zoned.host).toBe('[fe80::1]');
    expect(await ids('http://[fe80::1%eth0]/')).toContain('zoneId');
  });

  it('flags a percent-encoded host and shows what it decodes to', async () => {
    const item = await finding('https://%65%78ample.com/', 'percentHost');
    expect(item?.detail).toContain('“%65%78ample.com”');
    expect(item?.detail).toContain('decode to “example.com”');
    expect(await ids('http://%31%32%37.0.0.1/')).toContain('percentHost');
  });

  it('flags ports other than the default', async () => {
    expect(await ids('https://example.com:8443/')).toEqual(['port']);
    expect(await ids('https://example.com:443/')).toEqual([]);
    expect(await ids('http://example.com:80/')).toEqual(['plainHttp']);
  });
});

describe('international names', () => {
  it('decodes xn-- labels and catches Cyrillic lookalikes', async () => {
    // "аpple" with a Cyrillic а, as a browser turns it into xn-- form.
    const analysis = await analyzeUrl('https://\u0430pple.com/');
    expect(analysis.host).toBe('xn--pple-43d.com');
    expect(analysis.hostUnicode).toBe('\u0430pple.com');
    const look = analysis.findings.find((item) => item.id === 'lookalike');
    expect(look?.severity).toBe('high');
    expect(look?.detail).toContain('reads as “apple”');
    expect(look?.detail).toContain('а (U+0430, Cyrillic)');
    expect(analysis.findings.find((item) => item.id === 'punycode')?.detail).toContain(
      '“xn--pple-43d” is the encoded form of “аpple”',
    );
    // The same name pasted already encoded.
    expect(await ids('https://xn--pple-43d.com/')).toEqual(['lookalike', 'punycode']);
  });

  it('catches a name written entirely in lookalike letters', async () => {
    const analysis = await analyzeUrl('https://\u0440\u0430\u0443\u0440\u0430\u04cf.com/');
    expect(analysis.findings.find((item) => item.id === 'lookalike')?.detail).toContain(
      'reads as “paypal”',
    );
  });

  it('catches Greek lookalikes, and accents alongside them', async () => {
    expect((await finding('https://g\u03bf\u03bfgle.com', 'lookalike'))?.detail).toContain(
      'reads as “google”',
    );
    expect((await finding('https://\u0440ayp\u00e0l.com', 'lookalike'))?.detail).toContain(
      'reads as “paypal”',
    );
    // Accents alone are ordinary spelling in many languages: only the xn-- note.
    expect(await ids('https://payp\u00e0l.com')).toEqual(['punycode']);
  });

  it('flags mixed alphabets that do not read as plain letters', async () => {
    const item = await finding('https://\u0431ank\u0436.com', 'mixedScripts');
    expect(item?.detail).toContain('mixes letters from Cyrillic and Latin');
  });

  it('accepts genuine international names with only a note', async () => {
    expect(await ids('https://\u4f8b\u3048.jp/')).toEqual(['punycode']);
    expect(await ids('https://m\u00fcnchen.de/')).toEqual(['punycode']);
    expect(await ids('https://\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444/')).toEqual([
      'punycode',
      'punycode',
    ]);
    expect(await ids('https://\ud55c\uad6d\uc5b4.kr')).toEqual(['punycode']);
  });

  it('accepts a Cherokee name, whose letters a valid name keeps in capitals', async () => {
    // Lower-case Cherokee maps to capitals in a host, so the decoded label is upper case.
    const cherokee = await analyzeUrl('https://\uabb3\uab83\uab79.com/');
    expect(cherokee.hostUnicode).toBe('\u13e3\u13b3\u13a9.com');
    expect(cherokee.findings.map((item) => item.id)).toEqual(['punycode']);
    expect(await ids(`https://${cherokee.host ?? ''}/`)).toEqual(['punycode']);
    expect(await ids('https://\u13e3\u13b3\u13a9.com/')).toEqual(['punycode']);
    // A lower-case Cherokee letter left in a decoded label (here ꮃ before Ꮃ) is hand-made.
    expect(await ids('https://xn--p9d1488e.com/')).toEqual(['badPunycode']);
    // An upper-case Latin letter (here Ü) can only come from a hand-made label.
    expect(await ids('https://xn--mnchen-psa.de/')).toEqual(['badPunycode']);
    expect(await ids('https://xn--Mnchen-3ya.de/')).toEqual(['punycode']);
  });

  it('reports a label that only pretends to be encoded', async () => {
    expect(await ids('https://xn--abc-.com/')).toEqual(['badPunycode']);
    expect(await ids('https://xn--.com/')).toEqual(['badPunycode']);
  });

  it('works out lookalikes and scripts label by label', () => {
    expect(lookalike('example')).toBeNull();
    expect(lookalike('\u4f8b\u3048')).toBeNull();
    expect(lookalike('\u0430pple')).toEqual({ reads: 'apple', letters: ['\u0430'] });
    expect(lookalike('\u0435x\u0430mpl\u0435')).toEqual({
      reads: 'example',
      letters: ['\u0435', '\u0430'],
    });
    expect(mixedScripts('example')).toBeNull();
    expect(mixedScripts('\u65e5\u672c\u3054abc')).toBeNull();
    expect(mixedScripts('\ud55c\uad6dabc')).toBeNull();
    expect(mixedScripts('ab\u03b4c')).toEqual(['latin', 'greek']);
    expect(mixedScripts('123-456')).toBeNull();
  });
});

describe('the shape of the name', () => {
  it('flags another site’s name in front of the real one', async () => {
    const item = await finding(
      'https://www.example.com.account-verify.example.net/login',
      'domainInSubdomain',
    );
    expect(item?.detail).toContain('“example.com” appears at the start');
    expect(item?.detail).toContain('the site is example.net');
    expect(await ids('https://api.us.example.com/')).toEqual([]);
  });

  it('flags many subdomains, not counting www', async () => {
    expect(await ids('https://a.b.c.example.com/')).toEqual(['manySubdomains']);
    expect(await ids('https://www.a.b.example.com/')).toEqual([]);
    expect((await finding('https://a.b.c.d.example.org', 'manySubdomains'))?.detail).toContain(
      '4 levels of subdomain in front of example.org',
    );
  });

  it('flags another address in the path or query, but not the same site', async () => {
    expect(
      (await finding('https://example.net/www.example.com/login', 'domainInPath'))?.detail,
    ).toContain('“www.example.com”');
    expect(
      (await finding('https://example.net/r?url=https%3A%2F%2Fexample.org%2Fx', 'domainInPath'))
        ?.detail,
    ).toContain('“example.org”');
    expect(await ids('https://example.com/see/www.example.com/')).toEqual([]);
    expect(await ids('https://example.com/docs/index.html')).toEqual([]);
  });

  it('flags link shorteners and short-link shapes', async () => {
    expect(await ids('https://bit.ly/3xYzAbc')).toEqual(['shortener']);
    expect(await ids('https://x.co/a1B2c3')).toEqual(['shortLink']);
    expect(await ids('https://x.co/about/team')).toEqual([]);
  });

  it('flags trust words in the host, not the path', async () => {
    expect((await finding('https://secure-login.example.com/', 'words'))?.detail).toContain(
      '“login”, “secure”',
    );
    expect(await ids('https://example.com/login')).toEqual([]);
  });

  it('flags links to program files', async () => {
    expect(
      (await finding('https://example.com/files/invoice.pdf.exe', 'executable'))?.detail,
    ).toContain('“invoice.pdf.exe”');
    expect(await ids('https://example.com/report.pdf')).toEqual([]);
  });
});

describe('hidden characters and hostile input', () => {
  it('flags bidirectional controls and shows them', async () => {
    const analysis = await analyzeUrl('https://example.com/\u202Egnp.exe');
    expect(analysis.findings[0]?.id).toBe('bidi');
    const readout = analysisReadout(analysis);
    expect(JSON.stringify(readout)).toContain('⟨U+202E⟩');
    expect(JSON.stringify(readout)).not.toContain('\u202E');
  });

  it('flags invisible characters, even inside the host', async () => {
    const analysis = await analyzeUrl('https://exa\u200Bmple.com/');
    expect(analysis.findings.map((item) => item.id)).toContain('invisible');
    expect(visible('a\u200Bb\uFEFF')).toBe('a⟨U+200B⟩b⟨U+FEFF⟩');
  });

  it('flags null bytes and control characters', async () => {
    const analysis = await analyzeUrl('https://example.com\u0000.evil.example.net/');
    expect(analysis.findings[0]).toMatchObject({ id: 'control', severity: 'high' });
    expect(analysis.host).toBe('example.com.evil.example.net');
    expect(visible('a\u0000b\u007f')).toBe('a⟨U+0000⟩b⟨U+007F⟩');
  });

  it('handles 100,000 characters quickly and shows a shortened address', async () => {
    const started = Date.now();
    const long = `https://example.com/${'a/'.repeat(50_000)}`;
    const analysis = await analyzeUrl(long);
    expect(analysis.findings.map((item) => item.id)).toEqual(['long']);
    const readout = analysisReadout(analysis);
    const text = JSON.stringify(readout);
    expect(text).toContain('(100,020 characters in all)');
    expect(text.length).toBeLessThan(10_000);
    await expect(analyzeUrl('x'.repeat(100_000))).resolves.toBeTruthy();
    await expect(analyzeUrl('@'.repeat(100_000))).rejects.toThrow('cannot be read');
    // A host far past DNS limits: parsers differ on refusing it, but none may hang.
    await analyzeUrl(`https://${'a.'.repeat(50_000)}com`).catch(() => null);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('reads hostile but readable text without being fooled', async () => {
    expect(await ids(' \u0000javascript:alert(1)')).toEqual(['scriptScheme']);
    expect(await ids('JAVA\r\nSCRIPT:alert(1)')).toEqual(['scriptScheme', 'breaks']);
    expect(await ids('data:,hello')).toEqual(['dataScheme']);
    const word = await analyzeUrl('hello');
    expect([word.host, word.findings.map((item) => item.id)]).toEqual(['hello', ['noScheme']]);
    const bidi = await analyzeUrl('https://\u202Eexample.com/');
    expect([bidi.host, bidi.findings[0]?.id]).toEqual(['example.com', 'bidi']);
    const zoned = await analyzeUrl('http://[fe80::1%25en0%25x]/');
    expect([zoned.host, zoned.findings.map((item) => item.id)]).toEqual([
      '[fe80::1]',
      ['plainHttp', 'zoneId', 'ipv6Host'],
    ]);
    expect((await analyzeUrl('https:\\\\evil.example\\path')).host).toBe('evil.example');
    expect((await analyzeUrl('https://good.example\\@evil.example/')).host).toBe('good.example');
    expect(await ids('https://example.com:443/')).toEqual([]);
  });

  it('keeps a key named __proto__ harmless', async () => {
    expect(lookalike('__proto__')).toBeNull();
    await expect(analyzeUrl('https://example.com/__proto__?constructor=1')).resolves.toBeTruthy();
  });

  it('counts astral characters as one in the length check', async () => {
    const emoji = `https://example.com/${'😀'.repeat(150)}`;
    expect(await ids(emoji)).toEqual([]);
    expect(await ids(`https://example.com/${'😀'.repeat(190)}`)).toEqual(['long']);
  });
});

describe('the readout', () => {
  it('orders findings by severity and states each one in words', async () => {
    const analysis = await analyzeUrl(
      'http://www.example.com.account-verify.example.net/login?next=https://example.org/',
    );
    expect(analysis.findings.map((item) => item.id)).toEqual([
      'domainInSubdomain',
      'plainHttp',
      'manySubdomains',
      'domainInPath',
      'words',
    ]);
    const readout = analysisReadout(analysis);
    expect(readout.summary).toEqual({
      tone: 'danger',
      text: '5 warning signs found, 1 of them serious.',
    });
    const [signs, link] = readout.sections;
    expect(signs?.kind === 'rows' && signs.rows.map((row) => row.value)).toEqual([
      'High risk',
      'Caution',
      'Caution',
      'Caution',
      'Minor',
    ]);
    expect(link?.kind === 'rows' && link.rows.map((row) => row.label)).toEqual([
      s.address,
      s.scheme,
      s.host,
      s.registrable,
      s.subdomains,
      s.path,
    ]);
  });

  it('uses the sample to show several signs at once', async () => {
    expect((await analyzeUrl(s.sample)).findings.length).toBeGreaterThanOrEqual(3);
  });

  it('summarises medium and minor signs without calling them serious', async () => {
    expect(analysisReadout(await analyzeUrl('http://example.com')).summary).toEqual({
      tone: 'warn',
      text: '1 warning sign found, none of them serious on its own.',
    });
    expect(analysisReadout(await analyzeUrl('https://login.example.com')).summary?.tone).toBe(
      'info',
    );
  });
});

describe('the same answer in every engine', () => {
  const RealURL = URL;

  /**
   * Runs with a URL parser that reads some hosts as one browser engine does
   * where engines disagree: `read` returns null to refuse, or a host to report.
   */
  async function asEngine<T>(
    read: (text: string) => null | { hostname?: string },
    run: () => Promise<T>,
  ): Promise<T> {
    class EngineURL extends RealURL {
      constructor(text: string | URL, base?: string | URL) {
        const reading = read(String(text));
        if (!reading) throw new TypeError('Invalid URL');
        super(reading.hostname === undefined ? text : 'https://stand-in.example/', base);
        if (reading.hostname !== undefined) {
          Object.defineProperty(this, 'hostname', { value: reading.hostname });
        }
      }
    }
    vi.stubGlobal('URL', EngineURL);
    try {
      return await run();
    } finally {
      vi.unstubAllGlobals();
    }
  }

  // Chromium keeps a space (written, encoded, or mapped from another space) and * in a host, escaped.
  const CHROMIUM: Record<string, string> = {
    'https://a%20b.example.com/': 'a%20b.example.com',
    'https://a%C2%A0b.example.com/': 'a%20b.example.com',
    'https://a%E3%80%80b.example.com/': 'a%20b.example.com',
    'https://a*b.example.com/': 'a%2Ab.example.com',
    'https://a%2Ab.example.com/': 'a%2Ab.example.com',
  };
  const chromium = (text: string) =>
    Object.hasOwn(CHROMIUM, text) ? { hostname: CHROMIUM[text] } : {};
  // Firefox refuses broken xn-- labels and an empty hexadecimal part ("0x") that others read as 0.
  const firefox = (text: string) =>
    /xn--abc-|xn--u-ccb|\/\/(?:[\d.]*\.)?0x(?:[./:]|$)/i.test(text) ? null : {};

  it('refuses a space in the host however it is written, in every engine', async () => {
    for (const text of Object.keys(CHROMIUM).slice(0, 3)) {
      await expect(analyzeUrl(text)).rejects.toThrow('cannot be read as a link');
      await expect(asEngine(chromium, () => analyzeUrl(text))).rejects.toThrow(
        'cannot be read as a link',
      );
    }
  });

  it('shows a host with * the same way in every engine', async () => {
    expect((await analyzeUrl('https://a*b.example.com/')).host).toBe('a*b.example.com');
    for (const text of ['https://a*b.example.com/', 'https://a%2Ab.example.com/']) {
      expect((await asEngine(chromium, () => analyzeUrl(text))).host).toBe('a*b.example.com');
    }
  });

  it('reports a broken xn-- label in every engine rather than refusing the link', async () => {
    for (const read of [firefox, () => ({})]) {
      const analysis = await asEngine(read, () => analyzeUrl('https://user@XN--abc-.com:8443/x'));
      expect(analysis.host).toBe('xn--abc-.com');
      expect(analysis.findings.map((item) => item.id)).toEqual(['userinfo', 'badPunycode', 'port']);
      expect(await asEngine(read, () => ids('https://xn--u-ccb.com/'))).toEqual(['badPunycode']);
    }
  });

  it('reads an empty hexadecimal part as 0 in every engine, as the URL standard says', async () => {
    for (const read of [firefox, () => ({})]) {
      const zero = await asEngine(read, () => analyzeUrl('http://0x/'));
      expect(zero.host).toBe('0.0.0.0');
      expect(zero.findings.find((item) => item.id === 'ipDisguised')?.detail).toContain(
        'hexadecimal',
      );
      expect((await asEngine(read, () => analyzeUrl('http://1.2.3.0x/'))).host).toBe('1.2.3.0');
    }
  });

  it('reads numeric hosts by the URL standard', async () => {
    const host = async (text: string) => (await analyzeUrl(text)).host;
    expect(await host('http://0xffffffff/')).toBe('255.255.255.255');
    expect(await host('http://0X7F.1/')).toBe('127.0.0.1');
    expect(await host('http://1.2.65535/')).toBe('1.2.255.255');
    expect(await host('http://00000000000000000000000000177.1/')).toBe('127.0.0.1');
    expect(await host('http://127.0.0.1./')).toBe('127.0.0.1');
    expect(await ids('http://127.0.0.1./')).toEqual(['plainHttp', 'ipHost']);
    expect(await host('http://00x/')).toBe('00x');
    expect(await host('http://0x0x/')).toBe('0x0x');
    expect(await host('http://0x1g/')).toBe('0x1g');
    for (const text of [
      'http://4294967296/',
      'http://1.2.3.4.5/',
      'http://999.1.1.1/',
      'http://1.256.3.4/',
      'http://example.0x10/',
      'http://example.123/',
      'http://1..2/',
      'http://089/',
    ]) {
      await expect(analyzeUrl(text)).rejects.toThrow('cannot be read as a link');
    }
  });

  it('reads past characters that browsers drop from a host', async () => {
    const analysis = await analyzeUrl('https://exa\uFEFFmple.com/');
    expect(analysis.host).toBe('example.com');
    expect(analysis.findings.map((item) => item.id)).toContain('invisible');
    expect((await analyzeUrl('https://exa%E2%80%8Bmple.com/')).host).toBe('example.com');
  });

  it.each([
    'http://a[b.com/',
    'http://a]b.com/',
    'http://ab.com[/',
    'http://ab.com]:8080/',
    'http://a%5Bb.com/',
    'http://a%5Db.com/',
    'http://[a]b.com/',
    'http://[::1]x/',
    'http://[::1]x.com/',
    'http://[ab.com/',
  ])('refuses a bracket anywhere but around an IPv6 address: %s', async (text) => {
    await expect(analyzeUrl(text)).rejects.toThrow('cannot be read as a link');
  });

  it('refuses the other forbidden characters and keeps IPv6 hosts', async () => {
    // The other forbidden characters that can reach the host as written are refused too.
    for (const text of [
      'http://a<b.com/',
      'http://a>b.com/',
      'http://a^b.com/',
      'http://a|b.com/',
    ]) {
      await expect(analyzeUrl(text), text).rejects.toThrow('cannot be read as a link');
    }
    expect((await analyzeUrl('http://[::1]:8080/')).host).toBe('[::1]');
  });

  it('leaves a broken xn-- label beside non-ASCII letters to the engine, which refuses it', async () => {
    // Proves Node's refusal; Chromium, WebKit and Firefox were found to refuse them too by
    // running this logic in each browser during review.
    for (const text of ['http://\u00e4.xn--abc-/', 'http://\u00e4.xn--u-ccb.com/']) {
      await expect(analyzeUrl(text)).rejects.toThrow('cannot be read as a link');
    }
  });
});
