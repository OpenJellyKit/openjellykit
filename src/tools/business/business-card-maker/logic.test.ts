import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFArray, type PDFNumber } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { encodeQr } from '@/engines/qr-matrix';
import { defaultValues } from '@/lib/fields';
import {
  cardGeometry,
  contrastOn,
  displayWebsite,
  fitText,
  layoutBack,
  layoutFront,
  pixelSize,
  planPdf,
  POINTS_PER_MM,
  qrPayload,
  SAFE_MM,
  type DrawOp,
  type Measure,
} from './logic';
import { fields, type Options } from './options';
import { buildCardPdf } from './pdf';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
/** A rough stand-in for real fonts: every character is 0.55 em wide. */
const measure: Measure = (text, size) => Array.from(text).length * size * 0.55;

function texts(ops: DrawOp[]) {
  return ops.filter((op): op is Extract<DrawOp, { kind: 'text' }> => op.kind === 'text');
}

describe('cardGeometry', () => {
  it('knows the standard sizes and bleeds', () => {
    expect(cardGeometry({ cardSize: 'us', orientation: 'landscape', bleed: 'eighth' })).toEqual({
      width: 88.9,
      height: 50.8,
      bleed: 3.175,
    });
    expect(cardGeometry({ cardSize: 'eu', orientation: 'portrait', bleed: 'mm3' })).toEqual({
      width: 55,
      height: 85,
      bleed: 3,
    });
    expect(cardGeometry({ cardSize: 'jp', orientation: 'landscape', bleed: 'none' }).width).toBe(
      91,
    );
  });

  it('gives a US card with ⅛ in bleed as 3.75 × 2.25 in', () => {
    const geometry = cardGeometry(defaults);
    expect(pixelSize(geometry, 300)).toEqual({ width: 1125, height: 675 });
    expect(pixelSize(geometry, 600)).toEqual({ width: 2250, height: 1350 });
  });

  it('stays within the iPhone canvas limit at print resolution', () => {
    for (const cardSize of ['us', 'eu', 'jp', 'au'] as const) {
      const { width, height } = pixelSize(
        cardGeometry({ cardSize, orientation: 'landscape', bleed: 'mm3' }),
        600,
      );
      expect(width * height).toBeLessThan(16_700_000);
    }
  });
});

describe('helpers', () => {
  it('shrinks text to fit and says when it cannot', () => {
    expect(fitText('Short', 50, 4, 2, 'normal', 'sans', measure)).toEqual({
      size: 4,
      squeezed: false,
    });
    const fitted = fitText('A fairly long name here', 30, 4, 2, 'normal', 'sans', measure);
    expect(fitted.squeezed).toBe(false);
    expect(measure('A fairly long name here', fitted.size, 'normal', 'sans')).toBeLessThanOrEqual(
      30,
    );
    expect(fitText('x'.repeat(200), 30, 4, 2, 'normal', 'sans', measure)).toEqual({
      size: 2,
      squeezed: true,
    });
  });

  it('shows websites without scheme and www', () => {
    expect(displayWebsite('https://www.example.com/')).toBe('example.com');
    expect(displayWebsite('example.com/team')).toBe('example.com/team');
  });

  it('builds QR payloads', () => {
    expect(qrPayload({ qrTarget: 'website', website: 'example.com', email: '' })).toBe(
      'https://example.com',
    );
    expect(qrPayload({ qrTarget: 'website', website: 'http://x.example', email: '' })).toBe(
      'http://x.example',
    );
    expect(qrPayload({ qrTarget: 'email', website: '', email: 'a@b.example' })).toBe(
      'mailto:a@b.example',
    );
    expect(qrPayload({ qrTarget: 'email', website: 'x', email: ' ' })).toBe('');
  });

  it('picks readable text on the accent', () => {
    expect(contrastOn('#1d4e89')).toBe('#ffffff');
    expect(contrastOn('#f5d000')).toBe('#000000');
  });
});

describe('layoutFront', () => {
  it('places every line of the sample inside the safe area', () => {
    for (const frontLayout of ['left', 'center'] as const)
      for (const orientation of ['landscape', 'portrait'] as const) {
        const options = { ...defaults, frontLayout, orientation };
        const { width, height } = cardGeometry(options);
        const { ops, warnings } = layoutFront(options, measure);
        expect(warnings).toEqual([]);
        const lines = texts(ops);
        expect(lines.map((line) => line.text)).toEqual([
          'Fjordline Engineering',
          'Mara Lindqvist',
          'Structural Engineer',
          '+46 8 123 456 78',
          'mara@fjordline.example',
          'fjordline.example',
        ]);
        for (const line of lines) {
          expect(line.y - line.size, line.text).toBeGreaterThanOrEqual(SAFE_MM - 0.01);
          expect(line.y, line.text).toBeLessThanOrEqual(height - SAFE_MM + 0.01);
          const textWidth = measure(line.text, line.size, line.weight, 'sans');
          const left = line.align === 'left' ? line.x : line.x - textWidth / 2;
          expect(left, line.text).toBeGreaterThanOrEqual(SAFE_MM - 0.01);
          expect(left + textWidth, line.text).toBeLessThanOrEqual(width - SAFE_MM + 0.01);
        }
        // Lines do not overlap.
        for (let index = 1; index < lines.length; index += 1) {
          const previous = lines[index - 1];
          const current = lines[index];
          if (previous && current)
            expect(current.y - current.size).toBeGreaterThanOrEqual(previous.y - 0.01);
        }
      }
  });

  it('fills the bleed with the background', () => {
    const { ops } = layoutFront(defaults, measure);
    expect(ops[0]).toEqual({
      kind: 'rect',
      x: -3.175,
      y: -3.175,
      width: 88.9 + 6.35,
      height: 50.8 + 6.35,
      color: '#ffffff',
    });
  });

  it('warns when a line is too long, and keeps Unicode', () => {
    const { ops, warnings } = layoutFront(
      { ...defaults, name: 'Zoë 李 '.repeat(20), address: '' },
      measure,
    );
    expect(warnings).toEqual([s.tooLong(s.name)]);
    expect(texts(ops)[1]?.text).toContain('Zoë 李');
  });

  it('copes with an empty card and malformed colors', () => {
    const empty = {
      ...defaults,
      name: '',
      jobTitle: '',
      company: '',
      phone: '',
      email: '',
      website: '',
      background: 'nope',
    };
    const { ops, warnings } = layoutFront(empty, measure);
    expect(texts(ops)).toEqual([]);
    expect(warnings).toEqual([]);
    expect(ops[0]).toMatchObject({ kind: 'rect', color: '#ffffff' });
  });
});

describe('layoutBack', () => {
  it('sets the company on the accent color', () => {
    const { ops } = layoutBack(defaults, measure);
    expect(ops[0]).toMatchObject({ kind: 'rect', color: '#1d4e89' });
    expect(texts(ops).map((line) => [line.text, line.color])).toEqual([
      ['Fjordline Engineering', '#ffffff'],
      ['Bridges, built to last', '#ffffff'],
    ]);
  });

  it('draws a QR code for the website inside the safe area', () => {
    const options = { ...defaults, backStyle: 'qr' as const };
    const { width, height } = cardGeometry(options);
    const { ops, warnings } = layoutBack(options, measure, encodeQr);
    expect(warnings).toEqual([]);
    const qr = ops.find((op) => op.kind === 'qr');
    expect(qr?.kind).toBe('qr');
    if (qr?.kind !== 'qr') return;
    expect(qr.x).toBeGreaterThanOrEqual(SAFE_MM);
    expect(qr.y).toBeGreaterThanOrEqual(SAFE_MM);
    expect(qr.x + qr.size).toBeLessThanOrEqual(width - SAFE_MM);
    expect(qr.y + qr.size).toBeLessThanOrEqual(height - SAFE_MM);
    expect(qr.size).toBeGreaterThanOrEqual(10);
  });

  it('asks for a QR target when there is none', () => {
    const { ops, warnings } = layoutBack(
      { ...defaults, backStyle: 'qr', website: '', qrTarget: 'website' },
      measure,
    );
    expect(warnings).toEqual([s.qrNeedsTarget]);
    expect(ops.some((op) => op.kind === 'qr')).toBe(false);
  });

  it('marks a blank back as one-sided', () => {
    expect(layoutBack({ ...defaults, backStyle: 'none' }, measure).warnings).toEqual([s.blankBack]);
  });
});

describe('planPdf', () => {
  it('sizes the page to the bleed when there are no marks', () => {
    const plan = planPdf({ width: 85, height: 55, bleed: 3 }, false);
    expect(plan.pageWidth).toBeCloseTo(91 * POINTS_PER_MM, 6);
    expect(plan.pageHeight).toBeCloseTo(61 * POINTS_PER_MM, 6);
    expect(plan.trimBox.x).toBeCloseTo(3 * POINTS_PER_MM, 6);
    expect(plan.marks).toEqual([]);
  });

  it('draws eight marks that stay outside the bleed', () => {
    const plan = planPdf({ width: 85, height: 55, bleed: 3 }, true);
    expect(plan.marks).toHaveLength(8);
    const bleed = plan.bleedBox;
    for (const mark of plan.marks) {
      for (const [x, y] of [
        [mark.x1, mark.y1],
        [mark.x2, mark.y2],
      ] as const) {
        const inside =
          x > bleed.x && x < bleed.x + bleed.width && y > bleed.y && y < bleed.y + bleed.height;
        expect(inside).toBe(false);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(plan.pageWidth);
        expect(y).toBeLessThanOrEqual(plan.pageHeight);
      }
    }
  });
});

// A valid PNG of one white pixel, built from its parts.
function tinyPng(): Uint8Array {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Uint8Array) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (table[(c ^ byte) & 255] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const body = new Uint8Array([...Buffer.from(type, 'latin1'), ...data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    out.set(body, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.from([0, 255, 255, 255]))),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

function boxOf(page: ReturnType<PDFDocument['getPage']>, name: string): number[] {
  const array = page.node.lookup(PDFName.of(name), PDFArray);
  return array.asArray().map((item) => (item as PDFNumber).asNumber());
}

describe('buildCardPdf', () => {
  it('writes one page per side with trim and bleed boxes', async () => {
    const geometry = { width: 85, height: 55, bleed: 3 };
    const bytes = await buildCardPdf([tinyPng(), tinyPng()], geometry, true);
    // Page boxes are readable without decompressing object streams.
    expect(
      Buffer.from(bytes)
        .toString('latin1')
        .match(/\/TrimBox/g),
    ).toHaveLength(2);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    const page = pdf.getPage(0);
    const plan = planPdf(geometry, true);
    expect(page.getWidth()).toBeCloseTo(plan.pageWidth, 3);
    const trim = boxOf(page, 'TrimBox');
    expect(trim[2]! - trim[0]!).toBeCloseTo(85 * POINTS_PER_MM, 3);
    expect(trim[3]! - trim[1]!).toBeCloseTo(55 * POINTS_PER_MM, 3);
    const bleed = boxOf(page, 'BleedBox');
    expect(bleed[2]! - bleed[0]!).toBeCloseTo(91 * POINTS_PER_MM, 3);
  });

  it('writes a one-sided card as one page', async () => {
    const bytes = await buildCardPdf([tinyPng()], { width: 88.9, height: 50.8, bleed: 0 }, false);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(252, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(144, 1);
  });
});
