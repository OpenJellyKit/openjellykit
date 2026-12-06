import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { inspectUrl, parseUrl, safeDecode } from './logic';
import { s } from './strings';

function rows(readout: Readout): Record<string, string> {
  const section = readout.sections.find((entry) => entry.kind === 'rows');
  const out: Record<string, string> = {};
  for (const row of (section?.kind === 'rows' ? section.rows : []) as ReadoutRow[]) {
    out[row.label] = row.hint ? `${row.value} | ${row.hint}` : row.value;
  }
  return out;
}

function table(readout: Readout, index: number): string[][] {
  const tables = readout.sections.filter((entry) => entry.kind === 'table');
  const found = tables[index];
  return found?.kind === 'table' ? found.rows : [];
}

function notes(readout: Readout): string[] {
  return readout.sections.flatMap((entry) => (entry.kind === 'note' ? [entry.text] : []));
}

describe('inspectUrl', () => {
  it('breaks the sample into every part', () => {
    const readout = inspectUrl(s.sample);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'A valid https URL.' });
    expect(rows(readout)).toEqual({
      Protocol: 'https:',
      Username: 'ada',
      Password: 's3cret',
      Hostname: 'shop.example.com',
      Port: '8443',
      Origin: 'https://shop.example.com:8443',
      Path: '/en/caf%C3%A9/menu%20items/',
      Query: '?sort=price&tag=vegan&tag=gluten%20free&q=cr%C3%A8me+br%C3%BBl%C3%A9e',
      Fragment: '#reviews',
      'Normalized URL': s.sample,
    });
    expect(table(readout, 0)).toEqual([
      ['1', 'en', 'en'],
      ['2', 'caf%C3%A9', 'café'],
      ['3', 'menu%20items', 'menu items'],
      ['4', '', ''],
    ]);
    expect(table(readout, 1)).toEqual([
      ['1', 'sort', 'price'],
      ['2', 'tag', 'vegan'],
      ['3', 'tag', 'gluten free'],
      ['4', 'q', 'crème brûlée'],
    ]);
    expect(notes(readout)).toEqual([
      s.passwordWarning,
      'Repeated parameter names: tag. A server may read the first, the last or all of them.',
    ]);
  });

  it('names the default port and leaves missing parts as not set', () => {
    const parts = rows(inspectUrl('http://example.com'));
    expect(parts.Port).toBe('80 (the default)');
    expect(parts.Username).toBe('Not set');
    expect(parts.Query).toBe('Not set');
    expect(parts.Path).toBe('/');
    expect(rows(inspectUrl('https://example.com:443/')).Port).toBe('443 (the default)');
  });

  it('shows an international host as it was written', () => {
    const parts = rows(inspectUrl('https://bücher.example/straße?q=日本'));
    expect(parts.Hostname).toBe('xn--bcher-kva.example | Written as bücher.example');
    expect(parts.Path).toBe('/stra%C3%9Fe');
    expect(table(inspectUrl('https://bücher.example/?q=日本'), 0)).toEqual([['1', 'q', '日本']]);
  });

  it('reads IPv6 hosts and decodes a fragment', () => {
    const parts = rows(inspectUrl('http://[2001:db8::1]:8080/#caf%C3%A9'));
    expect(parts.Hostname).toBe('[2001:db8::1]');
    expect(parts.Port).toBe('8080');
    expect(parts['Fragment, decoded']).toBe('#café');
  });

  it('handles non-hierarchical URLs', () => {
    const readout = inspectUrl('mailto:ada@example.com?subject=Hi%20there');
    expect(rows(readout).Origin).toBe('Not set');
    expect(rows(readout).Path).toBe('ada@example.com');
    expect(readout.sections.filter((entry) => entry.kind === 'table')).toHaveLength(1);
  });

  it('assumes https for a bare host, and says so', () => {
    const readout = inspectUrl('  www.example.com/path?a=1 ');
    expect(rows(readout)['Normalized URL']).toBe('https://www.example.com/path?a=1');
    expect(notes(readout)[0]).toBe('No scheme was given, so it was read as https://.');
  });

  it('reads a bare host with a port as a host, not as a scheme', () => {
    const parts = rows(inspectUrl('example.com:8080/api?x=1'));
    expect(parts.Protocol).toBe('https:');
    expect(parts.Hostname).toBe('example.com');
    expect(parts.Port).toBe('8080');
    expect(parts.Path).toBe('/api');
    expect(rows(inspectUrl('mailto:someone@example.com')).Protocol).toBe('mailto:');
  });

  it('keeps a __proto__ parameter as an ordinary row', () => {
    expect(table(inspectUrl('https://x.test/?__proto__=1&constructor=2'), 0)).toEqual([
      ['1', '__proto__', '1'],
      ['2', 'constructor', '2'],
    ]);
  });

  it('caps very long tables and says so', () => {
    const query = Array.from({ length: 1200 }, (_, index) => `k${index}=${index}`).join('&');
    const readout = inspectUrl(`https://x.test/?${query}`);
    expect(table(readout, 0)).toHaveLength(500);
    expect(notes(readout)).toContain('Showing the first 500 of 1200 parameters.');
  });

  it('says why it cannot read the input', () => {
    expect(() => inspectUrl('not a url')).toThrow('That could not be read as a URL.');
    expect(() => inspectUrl('')).toThrow('That could not be read as a URL.');
    expect(() => inspectUrl('https://a.test\nhttps://b.test')).toThrow(
      'Paste one URL at a time; this text has 2 lines.',
    );
    expect(() => inspectUrl('https://exa mple.com')).toThrow('That could not be read as a URL.');
  });
});

describe('helpers', () => {
  it('decodes what it can and keeps malformed sequences', () => {
    expect(safeDecode('caf%C3%A9')).toBe('café');
    expect(safeDecode('100%25 %zz caf%C3%A9 %E2')).toBe('100% %zz café %E2');
  });

  it('reports the host as written only when it differs', () => {
    expect(parseUrl('https://EXAMPLE.com').writtenHost).toBeNull();
    expect(parseUrl('https://user@例え.jp').writtenHost).toBe('例え.jp');
  });
});
