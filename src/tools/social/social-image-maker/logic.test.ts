import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  coverRect,
  fileNameFor,
  fontFor,
  gradientLine,
  inset,
  isFixedSize,
  layoutDesign,
  resolveSize,
  SIZES,
  smallPrintAlign,
  weakestContrast,
  wrapText,
  type DesignText,
  type Measure,
} from './logic';

/** Every grapheme is half the font size wide; bold adds a tenth. */
const measure: Measure = (text, px, weight) => {
  const count = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]
    .length;
  return count * px * (weight === 'bold' ? 0.6 : 0.5);
};

const design = (overrides: Partial<DesignText> = {}): DesignText => ({
  headline: 'Hello world',
  subtitle: 'A subtitle',
  smallPrint: '',
  textSize: 100,
  align: 'left',
  valign: 'middle',
  logoAspect: null,
  logoCorner: 'top-left',
  logoSize: 14,
  ...overrides,
});

describe('sizes', () => {
  it('has the commonly recommended dimensions', () => {
    expect(SIZES['link-preview']).toMatchObject({ width: 1200, height: 630 });
    expect(SIZES['instagram-square']).toMatchObject({ width: 1080, height: 1080 });
    expect(SIZES['instagram-story']).toMatchObject({ width: 1080, height: 1920 });
    expect(SIZES['linkedin-banner']).toMatchObject({ width: 1584, height: 396 });
    expect(SIZES['x-header']).toMatchObject({ width: 1500, height: 500 });
    expect(SIZES['youtube-banner']).toMatchObject({ width: 2560, height: 1440 });
    expect(SIZES['youtube-thumbnail']).toMatchObject({ width: 1280, height: 720 });
  });

  it('keeps every zone and safe area inside its canvas', () => {
    for (const size of Object.values(SIZES)) {
      const rects = [
        ...(('safe' in size ? [size.safe] : []) as {
          x: number;
          y: number;
          width: number;
          height: number;
        }[]),
        ...size.guides.flatMap((g) => (g.shape === 'rect' ? [g.rect] : [])),
      ];
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(size.width);
        expect(r.y + r.height).toBeLessThanOrEqual(size.height);
      }
    }
  });

  it('centres the YouTube safe area, 1546 × 423, as YouTube specifies at 2560 wide', () => {
    const safe = SIZES['youtube-banner'].safe;
    expect(safe.width).toBe(1546);
    expect(safe.height).toBe(423);
    expect(safe.x * 2 + safe.width).toBe(2560);
    expect(safe.y * 2 + safe.height).toBe(1440);
  });

  it('resolves fixed and custom sizes, clamping custom ones', () => {
    expect(resolveSize('x-post', 1, 1)).toBe(SIZES['x-post']);
    expect(resolveSize('custom', 800, 400)).toMatchObject({ width: 800, height: 400, guides: [] });
    expect(resolveSize('custom', 5, 99_999)).toMatchObject({ width: 100, height: 4096 });
    expect(resolveSize('custom', Number.NaN, 300.6)).toMatchObject({ width: 100, height: 301 });
  });

  it('does not treat inherited names as sizes', () => {
    expect(isFixedSize('toString')).toBe(false);
    expect(isFixedSize('__proto__')).toBe(false);
    expect(isFixedSize('x-post')).toBe(true);
  });

  it('names files after the size', () => {
    expect(fileNameFor('link-preview', SIZES['link-preview'])).toBe('link-preview-1200x630');
    expect(fileNameFor('custom', { width: 640, height: 480 })).toBe('custom-640x480');
  });
});

describe('wrapText', () => {
  it('wraps greedily at spaces', () => {
    // 10 px per character at 20 px normal weight: 60 px holds 6 characters.
    expect(wrapText('aaa bb cc dddd', 60, 20, 'normal', measure)).toEqual(['aaa bb', 'cc', 'dddd']);
  });

  it('keeps explicit line breaks and drops empty lines', () => {
    expect(wrapText('one\n\ntwo\r\nthree', 1000, 20, 'normal', measure)).toEqual([
      'one',
      'two',
      'three',
    ]);
  });

  it('returns nothing for empty or blank text', () => {
    expect(wrapText('', 100, 20, 'normal', measure)).toEqual([]);
    expect(wrapText('   \n \t ', 100, 20, 'normal', measure)).toEqual([]);
  });

  it('breaks a word that is longer than the line', () => {
    expect(wrapText('abcdefghij', 40, 20, 'normal', measure)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('xy abcdefghij', 40, 20, 'normal', measure)).toEqual([
      'xy',
      'abcd',
      'efgh',
      'ij',
    ]);
  });

  it('never splits an emoji or an accented letter', () => {
    const lines = wrapText('👩‍👩‍👧é👍🏽ñ', 20, 20, 'normal', measure);
    expect(lines).toEqual(['👩‍👩‍👧é', '👍🏽ñ']);
  });

  it('wraps text with no spaces, such as Japanese', () => {
    expect(wrapText('こんにちは世界', 30, 20, 'normal', measure)).toEqual([
      'こんに',
      'ちは世',
      '界',
    ]);
  });

  it('measures bold text as wider', () => {
    expect(wrapText('aaaaa', 60, 20, 'bold', measure)).toEqual(['aaaaa']);
    expect(wrapText('aaaaaa', 60, 20, 'bold', measure)).toEqual(['aaaaa', 'a']);
  });

  it('handles very long input quickly', () => {
    const long = 'word '.repeat(20_000);
    const started = performance.now();
    const lines = wrapText(long, 500, 20, 'normal', measure);
    expect(lines.length).toBeGreaterThan(1000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('layoutDesign', () => {
  const square = SIZES['instagram-square'];

  it('insets the content by 7% of the shorter side', () => {
    const layout = layoutDesign(square, design(), measure);
    expect(layout.content).toEqual({ x: 76, y: 76, width: 928, height: 928 });
  });

  it('places the content inside the safe area when there is one', () => {
    const story = layoutDesign(SIZES['instagram-story'], design(), measure);
    expect(story.content.y).toBeGreaterThanOrEqual(250);
    expect(story.content.y + story.content.height).toBeLessThanOrEqual(1580);
    const banner = layoutDesign(SIZES['youtube-banner'], design(), measure);
    expect(banner.content.x).toBeGreaterThanOrEqual(507);
    expect(banner.content.x + banner.content.width).toBeLessThanOrEqual(507 + 1546);
  });

  it('anchors lines by alignment', () => {
    const left = layoutDesign(square, design({ align: 'left' }), measure);
    const center = layoutDesign(square, design({ align: 'center' }), measure);
    const right = layoutDesign(square, design({ align: 'right' }), measure);
    expect(left.headline.lines[0]?.x).toBe(76);
    expect(center.headline.lines[0]?.x).toBe(540);
    expect(right.headline.lines[0]?.x).toBe(1004);
  });

  it('centres the block vertically by default and moves it for top and bottom', () => {
    const one = design({ subtitle: '' });
    const middle = layoutDesign(square, one, measure);
    const top = layoutDesign(square, { ...one, valign: 'top' }, measure);
    const bottom = layoutDesign(square, { ...one, valign: 'bottom' }, measure);
    const px = middle.headline.px;
    expect(px).toBeCloseTo(92.8, 5);
    expect(middle.headline.lines[0]?.y).toBeCloseTo(540, 5);
    expect(top.headline.lines[0]?.y).toBeCloseTo(76 + (px * 1.15) / 2, 5);
    expect(bottom.headline.lines[0]?.y).toBeCloseTo(1004 - (px * 1.15) / 2, 5);
  });

  it('scales the text with the text size option', () => {
    const base = layoutDesign(square, design(), measure).headline.px;
    const big = layoutDesign(square, design({ textSize: 150 }), measure).headline.px;
    expect(big / base).toBeCloseTo(1.5, 5);
  });

  it('shrinks long text until it fits, without cutting it', () => {
    const headline = 'A rather long headline that needs several lines on a square post';
    const layout = layoutDesign(square, design({ headline, textSize: 200 }), measure);
    expect(layout.overflow).toBe(false);
    expect(layout.headline.px).toBeLessThan(185.6);
    expect(layout.headline.lines.map((l) => l.text).join(' ')).toBe(headline);
    const last = layout.subtitle.lines.at(-1);
    expect(last).toBeDefined();
    const bottom = (last?.y ?? 0) + (layout.subtitle.px * 1.35) / 2;
    expect(bottom).toBeLessThanOrEqual(1004 + 1e-6);
  });

  it('cuts off what cannot fit, with an ellipsis, and says so', () => {
    const headline = 'word '.repeat(400);
    const layout = layoutDesign(SIZES['linkedin-banner'], design({ headline }), measure);
    expect(layout.overflow).toBe(true);
    expect(layout.headline.lines.at(-1)?.text.endsWith('…')).toBe(true);
    const lastY = layout.headline.lines.at(-1)?.y ?? 0;
    expect(lastY).toBeLessThan(layout.content.y + layout.content.height);
  });

  it('lays out nothing for empty text', () => {
    const layout = layoutDesign(square, design({ headline: '', subtitle: ' ' }), measure);
    expect(layout.headline.lines).toEqual([]);
    expect(layout.subtitle.lines).toEqual([]);
    expect(layout.overflow).toBe(false);
  });

  it('puts a logo in the chosen corner and keeps text clear of it', () => {
    const topLeft = layoutDesign(square, design({ logoAspect: 2 }), measure);
    expect(topLeft.logo).toEqual({ x: 76, y: 76, width: 259.84, height: 129.92 });
    const bottomRight = layoutDesign(
      square,
      design({ logoAspect: 1, logoCorner: 'bottom-right', valign: 'bottom' }),
      measure,
    );
    expect(bottomRight.logo?.x).toBeCloseTo(1004 - 129.92, 5);
    expect(bottomRight.logo?.y).toBeCloseTo(1004 - 129.92, 5);
    const lastLine = bottomRight.subtitle.lines.at(-1);
    expect((lastLine?.y ?? 0) + (bottomRight.subtitle.px * 1.35) / 2).toBeLessThanOrEqual(
      (bottomRight.logo?.y ?? 0) + 1e-6,
    );
  });

  it('limits a very wide logo to half the content width', () => {
    const layout = layoutDesign(square, design({ logoAspect: 20 }), measure);
    expect(layout.logo?.width).toBeCloseTo(464, 5);
    expect(layout.logo?.height).toBeCloseTo(23.2, 5);
  });

  it('ignores a logo with no usable shape', () => {
    expect(layoutDesign(square, design({ logoAspect: 0 }), measure).logo).toBeNull();
    expect(layoutDesign(square, design({ logoAspect: Number.NaN }), measure).logo).toBeNull();
  });

  it('sets the small print at the bottom, opposite a bottom logo', () => {
    const plain = layoutDesign(
      square,
      design({ smallPrint: 'example.com', align: 'center' }),
      measure,
    );
    expect(plain.smallPrint.lines[0]).toMatchObject({ text: 'example.com', x: 540 });
    expect(plain.smallPrintAlign).toBe('center');
    const withLogo = layoutDesign(
      square,
      design({ smallPrint: 'example.com', logoAspect: 1, logoCorner: 'bottom-left' }),
      measure,
    );
    expect(withLogo.smallPrintAlign).toBe('right');
    expect(withLogo.smallPrint.lines[0]?.x).toBe(1004);
  });

  it('shortens small print that is too wide for its line', () => {
    const layout = layoutDesign(square, design({ smallPrint: 'x'.repeat(80) }), measure);
    const text = layout.smallPrint.lines[0]?.text ?? '';
    expect(text.endsWith('…')).toBe(true);
    expect(measure(text, layout.smallPrint.px, 'normal')).toBeLessThanOrEqual(928);
  });

  it('keeps a cut-off block inside the text area when the subtitle is dropped', () => {
    const layout = layoutDesign(
      SIZES['linkedin-banner'],
      design({ headline: 'word '.repeat(400), subtitle: 'sub '.repeat(100), logoAspect: 1 }),
      measure,
    );
    expect(layout.overflow).toBe(true);
    expect(layout.subtitle.lines).toEqual([]);
    const top = layout.logo ? layout.logo.y + layout.logo.height : layout.content.y;
    const first = layout.headline.lines[0];
    expect((first?.y ?? 0) - (layout.headline.px * 1.15) / 2).toBeGreaterThanOrEqual(top);
  });

  it('keeps a cut-off line, ellipsis included, within the line width', () => {
    const layout = layoutDesign(
      SIZES['linkedin-banner'],
      design({ headline: 'x'.repeat(2000) }),
      measure,
    );
    expect(layout.overflow).toBe(true);
    for (const line of layout.headline.lines) {
      expect(measure(line.text, layout.headline.px, 'bold')).toBeLessThanOrEqual(
        layout.content.width + 1e-6,
      );
    }
  });

  it('lays out the longest text the fields allow, unbroken emoji and RTL, quickly', () => {
    const started = performance.now();
    const layout = layoutDesign(
      SIZES['linkedin-banner'],
      design({ headline: '👩🏽‍💻'.repeat(200), subtitle: 'مرحبا '.repeat(50), textSize: 200 }),
      measure,
    );
    expect(layout.headline.lines.length).toBeGreaterThan(1);
    for (const line of layout.headline.lines) {
      expect(line.text.replaceAll('👩🏽‍💻', '').replace(/…$/, '')).toBe('');
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('works on the smallest custom size', () => {
    const tiny = resolveSize('custom', 100, 100);
    const layout = layoutDesign(tiny, design({ smallPrint: 'site', logoAspect: 1 }), measure);
    expect(layout.content.width).toBeGreaterThan(0);
    expect(Number.isFinite(layout.headline.px)).toBe(true);
  });
});

describe('smallPrintAlign', () => {
  it('follows the text unless a logo is at the bottom', () => {
    expect(smallPrintAlign({ align: 'right', logoCorner: 'top-left' }, false)).toBe('right');
    expect(smallPrintAlign({ align: 'right', logoCorner: 'bottom-right' }, true)).toBe('left');
  });
});

describe('painting maths', () => {
  it('covers the frame with a centred image', () => {
    expect(coverRect({ width: 2000, height: 1000 }, { width: 1000, height: 1000 })).toEqual({
      x: -500,
      y: 0,
      width: 2000,
      height: 1000,
    });
    expect(coverRect({ width: 100, height: 400 }, { width: 200, height: 200 })).toEqual({
      x: 0,
      y: -300,
      width: 200,
      height: 800,
    });
  });

  it('follows CSS angles for gradients', () => {
    const box = { width: 200, height: 100 };
    expect(gradientLine(box, 90)).toEqual({ x0: 0, y0: 50, x1: 200, y1: 50 });
    expect(gradientLine(box, 180)).toEqual({ x0: 100, y0: 0, x1: 100, y1: 100 });
    expect(gradientLine(box, 0)).toEqual({ x0: 100, y0: 100, x1: 100, y1: 0 });
    // 45° on a square reaches exactly from corner to corner.
    expect(gradientLine({ width: 100, height: 100 }, 45)).toEqual({
      x0: 0,
      y0: 100,
      x1: 100,
      y1: 0,
    });
  });

  it('computes WCAG contrast ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('red', '#000000')).toBe(21);
  });

  it('reports the weakest contrast over all background colors', () => {
    expect(weakestContrast('#ffffff', ['#000000', '#ffffff'])).toBeCloseTo(1, 5);
    expect(weakestContrast('#ffffff', [])).toBe(21);
  });

  it('writes canvas font shorthands', () => {
    expect(fontFor('serif', 40, 'bold')).toBe('700 40px Georgia, "Times New Roman", Times, serif');
    expect(fontFor('mono', 12.3456, 'normal')).toMatch(/^400 12\.35px ui-monospace/);
    expect(fontFor('sans', 0, 'normal')).toMatch(/^400 1px /);
  });

  it('insets without turning a rectangle inside out', () => {
    expect(inset({ x: 0, y: 0, width: 10, height: 100 }, 20)).toEqual({
      x: 5,
      y: 20,
      width: 0,
      height: 60,
    });
  });
});
