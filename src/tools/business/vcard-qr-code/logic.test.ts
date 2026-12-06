import { describe, expect, it } from 'vitest';
import { decodeQrPixels, encodeQr, matrixToPixels } from '@/engines/qr-matrix';
import {
  displayName,
  escapeText,
  foldLine,
  normaliseWebsite,
  vcardFile,
  vcardLines,
  vcardPayload,
  type Contact,
} from './logic';

const blank: Contact = {
  firstName: '',
  lastName: '',
  organization: '',
  jobTitle: '',
  mobile: '',
  workPhone: '',
  email: '',
  website: '',
  street: '',
  city: '',
  region: '',
  postalCode: '',
  country: '',
  note: '',
};

const alex: Contact = {
  ...blank,
  firstName: 'Alex',
  lastName: 'Rivera',
  organization: 'Northwind Design Studio',
  jobTitle: 'Lead Designer',
  mobile: '+1 555 0100',
  email: 'alex@example.com',
  website: 'https://example.com',
};

describe('vcardLines', () => {
  it('writes a minimal, valid vCard 3.0 with only the filled-in fields', () => {
    expect(vcardLines(alex)).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Rivera;Alex;;;',
      'FN:Alex Rivera',
      'ORG:Northwind Design Studio',
      'TITLE:Lead Designer',
      'TEL;TYPE=CELL:+1 555 0100',
      'EMAIL;TYPE=INTERNET:alex@example.com',
      'URL:https://example.com',
      'END:VCARD',
    ]);
  });

  it('writes the work phone, the address in its seven parts and the note', () => {
    const lines = vcardLines({
      ...alex,
      workPhone: '+44 20 7946 0000',
      street: '1 Long Lane, Unit 4',
      city: 'London',
      postalCode: 'SE1 4PG',
      country: 'United Kingdom',
      note: 'Met at the fair;\nask about prints',
    });
    expect(lines).toContain('TEL;TYPE=WORK,VOICE:+44 20 7946 0000');
    expect(lines).toContain('ADR;TYPE=WORK:;;1 Long Lane\\, Unit 4;London;;SE1 4PG;United Kingdom');
    expect(lines).toContain('NOTE:Met at the fair\\;\\nask about prints');
  });

  it('uses the organization as the display name when there is no personal name', () => {
    const lines = vcardLines({ ...blank, organization: 'Acme; Sons' });
    expect(lines).toContain('N:;;;;');
    expect(lines).toContain('FN:Acme\\; Sons');
  });

  it('keeps names in any script', () => {
    const lines = vcardLines({ ...blank, firstName: 'Zoë', lastName: '王' });
    expect(lines).toContain('FN:Zoë 王');
    expect(lines).toContain('N:王;Zoë;;;');
  });

  it('refuses a card with neither a name nor an organization', () => {
    expect(() => vcardLines({ ...blank, mobile: '123', organization: '   ' })).toThrow(
      'Enter a name or an organization: a contact card needs one of them.',
    );
  });

  it('refuses an email address without an @', () => {
    expect(() => vcardLines({ ...alex, email: 'alex.example.com' })).toThrow(
      '“alex.example.com” does not look like an email address.',
    );
  });

  it('cannot be broken out of with line breaks in a single-line field', () => {
    const lines = vcardLines({ ...alex, mobile: '123\r\nEND:VCARD\r\nBEGIN:VCARD' });
    expect(lines.filter((line) => line === 'END:VCARD')).toHaveLength(1);
    expect(lines).toContain('TEL;TYPE=CELL:123 END:VCARD BEGIN:VCARD');
  });
});

describe('escapeText', () => {
  it('escapes backslash first, then comma, semicolon and every kind of line break', () => {
    expect(escapeText('a\\b,c;d\ne\r\nf\rg')).toBe('a\\\\b\\,c\\;d\\ne\\nf\\ng');
    expect(escapeText('')).toBe('');
  });
});

describe('normaliseWebsite', () => {
  it('adds https:// to a bare host and keeps an explicit scheme', () => {
    expect(normaliseWebsite('example.com/about')).toBe('https://example.com/about');
    expect(normaliseWebsite('http://example.com')).toBe('http://example.com');
    expect(normaliseWebsite('  ')).toBe('');
  });
});

describe('displayName', () => {
  it('joins the parts that are present', () => {
    expect(displayName({ ...blank, lastName: 'Rivera' })).toBe('Rivera');
    expect(displayName(blank)).toBe('');
  });
});

describe('foldLine', () => {
  it('leaves a line of 75 octets alone', () => {
    expect(foldLine('x'.repeat(75))).toBe('x'.repeat(75));
  });

  it('folds longer lines into 75 then 74 octets after a leading space', () => {
    const folded = foldLine('x'.repeat(200));
    const lines = folded.split('\r\n');
    expect(lines.map((line) => line.length)).toEqual([75, 75, 52]);
    expect(lines.slice(1).every((line) => line.startsWith(' '))).toBe(true);
    expect(lines.map((line, index) => (index ? line.slice(1) : line)).join('')).toBe(
      'x'.repeat(200),
    );
  });

  it('never splits a multi-byte character', () => {
    const line = `NOTE:${'é'.repeat(60)}🎉${'東'.repeat(30)}`;
    const encoder = new TextEncoder();
    const physical = foldLine(line).split('\r\n');
    for (const part of physical) expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    expect(physical.map((part, index) => (index ? part.slice(1) : part)).join('')).toBe(line);
  });
});

describe('vcardFile and vcardPayload', () => {
  it('ends the file with CRLF and keeps the payload unfolded', () => {
    const contact = { ...alex, note: 'n'.repeat(120) };
    expect(vcardFile(contact).endsWith('END:VCARD\r\n')).toBe(true);
    expect(vcardFile(contact)).toContain('\r\n n');
    expect(vcardPayload(contact)).toContain(`NOTE:${'n'.repeat(120)}`);
    expect(vcardPayload(contact).split('\r\n')[0]).toBe('BEGIN:VCARD');
  });

  it('reads back exactly from the QR code', async () => {
    const payload = vcardPayload({ ...alex, firstName: 'Zoë', note: 'Café; 東京' });
    const { data, width, height } = matrixToPixels(encodeQr(payload, 'M'));
    expect(await decodeQrPixels(data, width, height)).toBe(payload);
  });
});
