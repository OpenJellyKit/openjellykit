import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import type { Readout } from '@/lib/readout';
import { cleanUserAgent, describeUserAgent, inspectUserAgent } from './logic';

const details = (readout: Readout): Record<string, string> => {
  const section = readout.sections[0];
  if (section?.kind !== 'rows') throw new Error('no rows');
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
};
const notes = (readout: Readout) =>
  readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const WINDOWS_7 = 'Mozilla/5.0 (Windows NT 6.1; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';

describe('cleanUserAgent', () => {
  it('trims and drops a copied header name', () => {
    expect(cleanUserAgent(`  User-Agent: ${FIREFOX_LINUX}\n`)).toBe(FIREFOX_LINUX);
    expect(cleanUserAgent(`user-agent:${FIREFOX_LINUX}`)).toBe(FIREFOX_LINUX);
  });

  it('refuses empty, multi-line and huge input', () => {
    expect(() => cleanUserAgent(' \n ')).toThrow('Paste a user-agent string.');
    expect(() => cleanUserAgent(`${FIREFOX_LINUX}\n${GOOGLEBOT}`)).toThrow(
      'Paste one user-agent string at a time',
    );
    expect(() => cleanUserAgent('a'.repeat(2049))).toThrow('far longer than any real');
  });
});

describe('inspectUserAgent', () => {
  it('reads desktop Chrome on Windows and explains the frozen parts', async () => {
    const result = await inspectUserAgent(CHROME_WINDOWS);
    expect(result.summary).toEqual({ tone: 'ok', text: 'Chrome 131 on Windows · Desktop' });
    expect(details(result)).toEqual({
      Browser: 'Chrome 131.0.0.0',
      Engine: 'Blink',
      'Operating system': 'Windows NT 10.0 (10)',
      'Device type': 'Desktop',
    });
    expect(notes(result)).toEqual([
      'Windows 11 still reports itself as Windows NT 10.0, so this may be Windows 10 or Windows 11.',
      'Chromium-based browsers now send only the major version: the digits after it are always zeros.',
    ]);
  });

  it('reads an older Windows by name', async () => {
    const result = await inspectUserAgent(WINDOWS_7);
    expect(result.summary?.text).toBe('Firefox 115 on Windows 7 · Desktop');
    expect(details(result).Engine).toBe('Gecko 115.0');
    expect(notes(result)).toEqual([]);
  });

  it('reads Safari on an iPhone and an iPad', async () => {
    const phone = await inspectUserAgent(SAFARI_IPHONE);
    expect(phone.summary?.text).toBe('Safari 17 on iOS 17.5 · Mobile phone');
    expect(details(phone)).toMatchObject({
      Engine: 'WebKit 605.1.15',
      'Device vendor': 'Apple',
      'Device model': 'iPhone',
    });
    expect((await inspectUserAgent(IPAD)).summary?.text).toBe('Safari 16 on iOS 16.6 · Tablet');
  });

  it('reads Chrome on Android and macOS Safari with their caveats', async () => {
    const android = await inspectUserAgent(CHROME_ANDROID);
    expect(android.summary?.text).toBe('Chrome 131 on Android · Mobile phone');
    expect(notes(android)[0]).toContain('Android 10; K');
    const mac = await inspectUserAgent(SAFARI_MAC);
    expect(mac.summary?.text).toBe('Safari 17 on macOS · Desktop');
    expect(details(mac)['Operating system']).toBe('macOS 10.15.7 (Catalina)');
    expect(notes(mac)[0]).toContain('10.15.7');
  });

  it('reads Firefox on Linux', async () => {
    const result = await inspectUserAgent(FIREFOX_LINUX);
    expect(result.summary?.text).toBe('Firefox 133 on Linux · Desktop');
  });

  it('marks crawlers', async () => {
    const result = await inspectUserAgent(GOOGLEBOT);
    expect(result.summary?.text).toBe('Googlebot 2 · Bot or crawler');
    expect(notes(result)[0]).toContain('automated client');
  });

  it('says plainly when nothing is recognised', async () => {
    for (const text of ['🙂 ünïcödé 浏览器', 'zzz', '<script>alert(1)</script>']) {
      const result = await inspectUserAgent(text);
      expect(result.summary).toEqual({ tone: 'warn', text: 'Not a browser this tool recognises' });
      expect(details(result).Browser).toBe('Not stated');
    }
  });

  it(
    'takes time in proportion to the length of hostile input',
    async () => {
      const hostile = (size: number) => `Mozilla/5.0 (${'a;'.repeat(size)})`;
      await expect(inspectUserAgent(hostile(1_000))).resolves.toHaveProperty('summary');
      // The parser loads on first use; once loaded, one parse is the text through it. Within the
      // longest text this tool accepts (2,048 characters) the parser's fixed cost hides how its
      // time grows, so the parse is measured on longer text, which cleanUserAgent would refuse.
      const { default: Bowser } = await import('bowser');
      expect(() => cleanUserAgent(hostile(1_100))).toThrow();
      const growth = measureGrowth(hostile, (text) => describeUserAgent(text, Bowser.parse(text)), {
        start: 250,
        max: 4_000,
      });
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('describeUserAgent', () => {
  it('fills gaps with "Not stated"', () => {
    const result = describeUserAgent('x', {
      browser: { name: 'Thing' },
      os: {},
      platform: {},
      engine: {},
    });
    expect(result.summary?.text).toBe('Thing · Unknown device');
    expect(details(result)).toEqual({
      Browser: 'Thing',
      Engine: 'Not stated',
      'Operating system': 'Not stated',
      'Device type': 'Unknown device',
    });
  });
});
