import { describe, expect, it } from 'vitest';
import { decodeQrPixels, encodeQr, matrixToPixels } from '@/engines/qr-matrix';
import {
  classifyPayload,
  distinct,
  scanReadout,
  scanSizes,
  splitEscaped,
  vcardProperties,
} from './logic';

const values = (text: string) =>
  Object.fromEntries(classifyPayload(text).rows.map((row) => [row.label, row.value]));

describe('splitEscaped', () => {
  it('splits on unescaped separators and drops the escapes', () => {
    expect(splitEscaped('a\\;b;c\\\\;d', ';')).toEqual(['a;b', 'c\\', 'd']);
    expect(splitEscaped('', ';')).toEqual(['']);
    expect(splitEscaped('trailing\\', ';')).toEqual(['trailing\\']);
  });
});

describe('classifyPayload', () => {
  it('reads a Wi-Fi code with escaped characters', () => {
    const decoded = classifyPayload('WIFI:T:WPA;S:Caf\\;é \\"Guest\\";P:p\\:ss\\,1;H:true;;');
    expect(decoded.kind).toBe('Wi-Fi network');
    expect(values('WIFI:T:WPA;S:Caf\\;é \\"Guest\\";P:p\\:ss\\,1;H:true;;')).toEqual({
      'Network name': 'Caf;é "Guest"',
      Security: 'WPA',
      Password: 'p:ss,1',
      'Hidden network': 'Yes',
    });
  });

  it('shows an open network without a password, fields in any order', () => {
    expect(values('wifi:S:Lobby;T:nopass;P:ignored;;')).toMatchObject({
      'Network name': 'Lobby',
      Security: 'None (open network)',
    });
    expect(values('WIFI:S:Lobby;;')).not.toHaveProperty('Password');
  });

  it('reads a folded vCard with escapes, groups and several phones', () => {
    const card = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Rivera;Zoë;;;',
      'FN:Zoë Rivera',
      'ORG:Northwind\\, Inc.;Design',
      'item1.TEL;TYPE=CELL:+1 555 0100',
      'TEL;TYPE=WORK:+1 555 0199',
      'EMAIL:zoe@example.com',
      'ADR;TYPE=WORK:;;1 Long Lane;Leeds;;LS1 1AA;UK',
      'NOTE:Line one\\nline two that is folded ',
      ' across two lines',
      'END:VCARD',
    ].join('\r\n');
    const decoded = classifyPayload(card);
    expect(decoded.kind).toBe('Contact card');
    expect(decoded.rows).toEqual(
      expect.arrayContaining([
        { label: 'Name', value: 'Zoë Rivera' },
        { label: 'Organization', value: 'Northwind, Inc., Design' },
        { label: 'Phone', value: '+1 555 0100', copy: true },
        { label: 'Phone', value: '+1 555 0199', copy: true },
        { label: 'Email', value: 'zoe@example.com', copy: true },
        { label: 'Address', value: '1 Long Lane, Leeds, LS1 1AA, UK' },
        { label: 'Note', value: 'Line one\nline two that is folded across two lines' },
      ]),
    );
  });

  it('falls back to N for a vCard without FN', () => {
    expect(values('BEGIN:VCARD\nN:Doe;Jane;;;\nEND:VCARD').Name).toBe('Jane Doe');
  });

  it('reads a MECARD', () => {
    expect(values('MECARD:N:Doe,John;TEL:+15550100;EMAIL:j@example.com;;')).toMatchObject({
      Name: 'John Doe',
      Phone: '+15550100',
      Email: 'j@example.com',
    });
  });

  it('shows a web link with its site and never more than a warning', () => {
    const decoded = classifyPayload('https://example.com/menu?table=4');
    expect(decoded.kind).toBe('Web link');
    expect(values('https://example.com/menu?table=4')).toMatchObject({
      Link: 'https://example.com/menu?table=4',
      Site: 'example.com',
    });
    expect(decoded.notes.map((note) => note.tone)).toEqual(['info']);
  });

  it('warns about plain http, encoded lookalike names and hidden destinations', () => {
    expect(classifyPayload('http://example.com').notes.map((n) => n.tone)).toEqual([
      'info',
      'warn',
    ]);
    const lookalike = classifyPayload('https://pаypal.com/login');
    expect(lookalike.notes.some((note) => note.text.includes('xn--'))).toBe(true);
    const hidden = classifyPayload('https://bank.example.com@evil.example/');
    expect(hidden.notes.find((note) => note.tone === 'danger')?.text).toContain('evil.example');
  });

  it('flags addresses that are not web links', () => {
    const decoded = classifyPayload('javascript:alert(1)');
    expect(decoded.kind).toBe('Link to an app or a non-web address');
    expect(decoded.notes[0]?.tone).toBe('danger');
    expect(decoded.notes[0]?.text).toContain('“javascript”');
    expect(classifyPayload('intent://scan/#Intent;scheme=zxing;end').kind).toBe(
      'Link to an app or a non-web address',
    );
  });

  it('treats prose with a colon as text', () => {
    expect(classifyPayload('Note: meet at 10').kind).toBe('Text');
    expect(classifyPayload('C:\\Users').kind).toBe('Text');
    expect(classifyPayload('').kind).toBe('Text');
  });

  it('reads email, phone, text message and location codes', () => {
    expect(values('mailto:a@example.com?subject=Hi%20there&body=See+you')).toMatchObject({
      To: 'a@example.com',
      Subject: 'Hi there',
      Message: 'See you',
    });
    expect(values('tel:+1-555-0100').Number).toBe('+1-555-0100');
    expect(values('SMSTO:+15550100:Hello: world')).toMatchObject({
      Number: '+15550100',
      Message: 'Hello: world',
    });
    expect(values('sms:+15550100?body=Hi')).toMatchObject({ Number: '+15550100', Message: 'Hi' });
    expect(values('geo:51.5007,-0.1246?q=Big+Ben')).toMatchObject({
      Latitude: '51.5007',
      Longitude: '-0.1246',
    });
  });

  it('reads a two-factor key and warns that it is a secret', () => {
    const text = 'otpauth://totp/Example:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Example';
    const decoded = classifyPayload(text);
    expect(decoded.kind).toBe('Two-factor authentication key');
    expect(values(text)).toMatchObject({ Issuer: 'Example', Account: 'alice@example.com' });
    expect(decoded.notes[0]?.tone).toBe('danger');
  });

  it('survives a malformed percent escape', () => {
    expect(values('mailto:%E0%A4%A?subject=%zz').To).toBe('%E0%A4%A');
  });
});

describe('vcardProperties', () => {
  it('unfolds lines continued with a space or a tab', () => {
    expect(vcardProperties('FN:Al\r\n ex\n\tander\nTEL:1')).toEqual([
      ['FN', 'Alexander'],
      ['TEL', '1'],
    ]);
  });
});

describe('scanReadout', () => {
  it('summarises one code and shows its raw text and character count', () => {
    const readout = scanReadout(['Hello 👋 world']);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'Found a QR code: Text' });
    expect(readout.sections).toContainEqual({
      kind: 'rows',
      title: undefined,
      rows: [{ label: 'Characters', value: '13' }],
    });
    expect(readout.sections.at(-1)).toEqual({
      kind: 'code',
      title: 'Raw contents',
      text: 'Hello 👋 world',
      wrap: true,
    });
  });

  it('titles each code when there are several', () => {
    const readout = scanReadout(['one', 'https://example.com']);
    expect(readout.summary?.text).toBe('Found 2 QR codes');
    const titles = readout.sections.flatMap((section) =>
      section.kind === 'rows' && section.title ? [section.title] : [],
    );
    expect(titles).toEqual(['Code 1 of 2: Text', 'Code 2 of 2: Web link']);
  });
});

describe('distinct and scanSizes', () => {
  it('drops repeats and empty results', () => {
    expect(distinct(['a', '', 'b', 'a'])).toEqual(['a', 'b']);
  });

  it('tries a large then a small size, never upscaling', () => {
    expect(scanSizes(4000, 3000)).toEqual([1600, 800]);
    expect(scanSizes(1200, 900)).toEqual([1200, 800]);
    expect(scanSizes(600, 300)).toEqual([600]);
  });
});

describe('decoding end to end', () => {
  it('reads what the encoder wrote, Unicode included', async () => {
    const text = 'WIFI:T:WPA;S:Café 東京;P:12345678;;';
    const { data, width, height } = matrixToPixels(encodeQr(text, 'M'), 3, 6);
    const decoded = await decodeQrPixels(data, width, height);
    expect(decoded).toBe(text);
    expect(values(decoded ?? '')['Network name']).toBe('Café 東京');
  });
});
