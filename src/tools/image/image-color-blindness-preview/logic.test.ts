import { describe as group, expect, it } from 'vitest';
import { simulateRgb } from '@/engines/color-vision';
import {
  describe,
  GAP,
  LABEL_HEIGHT,
  layout,
  paneSize,
  simulateViews,
  viewLabel,
  viewsFor,
} from './logic';

group('viewsFor', () => {
  it('lists the original first when asked', () => {
    expect(viewsFor({ original: true })).toEqual([
      'original',
      'protan',
      'deutan',
      'tritan',
      'achroma',
    ]);
    expect(viewsFor({ original: false })).toEqual(['protan', 'deutan', 'tritan', 'achroma']);
  });
});

group('paneSize', () => {
  it('scales the longer side down to the maximum', () => {
    expect(paneSize({ width: 4000, height: 3000 }, 720)).toEqual({ width: 720, height: 540 });
    expect(paneSize({ width: 1000, height: 2000 }, 480)).toEqual({ width: 240, height: 480 });
  });

  it('never enlarges and never reaches zero', () => {
    expect(paneSize({ width: 300, height: 200 }, 1024)).toEqual({ width: 300, height: 200 });
    expect(paneSize({ width: 10_000, height: 1 }, 480)).toEqual({ width: 480, height: 1 });
  });
});

group('layout', () => {
  it('makes a labelled 2 × 2 grid of four views', () => {
    const plan = layout(
      { width: 800, height: 600 },
      { original: false, labels: true, size: '480' },
    );
    expect(plan.pane).toEqual({ width: 480, height: 360 });
    expect(plan.width).toBe(480 * 2 + GAP);
    expect(plan.height).toBe((LABEL_HEIGHT + 360) * 2 + GAP);
    expect(plan.cells.map((c) => [c.view, c.x, c.y, c.labelY])).toEqual([
      ['protan', 0, LABEL_HEIGHT, 0],
      ['deutan', 480 + GAP, LABEL_HEIGHT, 0],
      ['tritan', 0, 400 + GAP + LABEL_HEIGHT, 400 + GAP],
      ['achroma', 480 + GAP, 400 + GAP + LABEL_HEIGHT, 400 + GAP],
    ]);
  });

  it('puts five views of a wide picture in rows of two, and of a tall one in rows of three', () => {
    const wide = layout(
      { width: 1600, height: 900 },
      { original: true, labels: false, size: '720' },
    );
    expect(wide.width).toBe(720 * 2 + GAP);
    expect(wide.height).toBe(405 * 3 + GAP * 2);
    const tall = layout(
      { width: 900, height: 1600 },
      { original: true, labels: false, size: '720' },
    );
    expect(tall.width).toBe(405 * 3 + GAP * 2);
    expect(tall.height).toBe(720 * 2 + GAP);
  });

  it('keeps every cell inside the sheet', () => {
    for (const size of ['480', '720', '1024'] as const) {
      for (const original of [true, false]) {
        const plan = layout({ width: 5000, height: 3333 }, { original, labels: true, size });
        for (const cell of plan.cells) {
          expect(cell.x + plan.pane.width).toBeLessThanOrEqual(plan.width);
          expect(cell.y + plan.pane.height).toBeLessThanOrEqual(plan.height);
        }
        // Small enough for iOS Safari's canvas limit at the largest setting.
        expect(plan.width * plan.height).toBeLessThan(4096 * 4096);
      }
    }
  });
});

group('labels', () => {
  it('names the full deficiencies at 100% and the milder forms below', () => {
    expect(viewLabel('original', 50)).toBe('Original');
    expect(viewLabel('deutan', 100)).toBe('Deuteranopia (green-blind)');
    expect(viewLabel('deutan', 60)).toBe('Deuteranomaly, 60%');
    expect(viewLabel('achroma', 30)).toBe('Reduced color, 30%');
  });

  it('describes the whole sheet for screen readers', () => {
    expect(describe({ original: false, severity: 100 })).toBe(
      'The image shown as seen with: Protanopia (red-blind), Deuteranopia (green-blind), Tritanopia (blue-blind), Achromatopsia (no color)',
    );
  });
});

group('simulateViews', () => {
  const pixel = (r: number, g: number, b: number, a = 255) => new Uint8ClampedArray([r, g, b, a]);

  it('matches the color-vision engine for each view and leaves the input alone', () => {
    const input = pixel(200, 40, 40);
    const [protan, achroma] = simulateViews(input, ['protan', 'achroma'], 100);
    expect([...input]).toEqual([200, 40, 40, 255]);
    const expected = simulateRgb({ r: 200 / 255, g: 40 / 255, b: 40 / 255 }, 'protan');
    expect(protan![0]).toBeCloseTo(expected.r * 255, -0.5);
    expect(protan![1]).toBeCloseTo(expected.g * 255, -0.5);
    expect(protan![2]).toBeCloseTo(expected.b * 255, -0.5);
    // Achromatopsia is grey: all three channels equal.
    expect(achroma![0]).toBe(achroma![1]);
    expect(achroma![1]).toBe(achroma![2]);
  });

  it('keeps white white, black black and alpha untouched', () => {
    const input = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 17]);
    for (const view of simulateViews(input, ['protan', 'deutan', 'tritan', 'achroma'], 100)) {
      expect([...view]).toEqual([255, 255, 255, 255, 0, 0, 0, 17]);
    }
  });

  it('changes nothing at 0% and clamps out-of-range severity', () => {
    const input = pixel(12, 200, 99);
    expect([...simulateViews(input, ['deutan'], 0)[0]!]).toEqual([12, 200, 99, 255]);
    expect(simulateViews(input, ['deutan'], 400)).toEqual(simulateViews(input, ['deutan'], 100));
  });

  it('handles empty input and a 2-megapixel picture', () => {
    expect(simulateViews(new Uint8ClampedArray(0), ['protan'], 100)[0]!.length).toBe(0);
    const big = new Uint8ClampedArray(2_000_000 * 4).fill(128);
    const started = performance.now();
    const views = simulateViews(big, ['protan', 'deutan', 'tritan', 'achroma'], 100);
    expect(views).toHaveLength(4);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

group('hostile and boundary input', () => {
  it('lays out a sliver of a picture without zero-sized or overflowing panes', () => {
    const plan = layout(
      { width: 1, height: 100_000 },
      { original: true, labels: true, size: '480' },
    );
    expect(plan.pane).toEqual({ width: 1, height: 480 });
    expect(plan.cells).toHaveLength(5);
    for (const cell of plan.cells) {
      expect(cell.x + plan.pane.width).toBeLessThanOrEqual(plan.width);
      expect(cell.y + plan.pane.height).toBeLessThanOrEqual(plan.height);
    }
  });

  it('leaves alpha alone and the input untouched', () => {
    const input = new Uint8ClampedArray([10, 200, 30, 77]);
    const [view] = simulateViews(input, ['achroma'], 100);
    expect(view?.[3]).toBe(77);
    expect([...input]).toEqual([10, 200, 30, 77]);
  });
});
