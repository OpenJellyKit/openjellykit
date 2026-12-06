import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { planFrame, traceRoundedRect, type PathLike } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('planFrame', () => {
  it('adds the border and space on every side, as shares of the shorter side', () => {
    // Shorter side 1000 → 1% = 10 px. Border 3% = 30, space 6% = 60.
    const plan = planFrame({ width: 1500, height: 1000 }, base);
    expect(plan.width).toBe(1500 + 2 * 30 + 2 * 60);
    expect(plan.height).toBe(1000 + 2 * 30 + 2 * 60);
    expect(plan.frame).toEqual({ x: 60, y: 60, width: 1560, height: 1060 });
    expect(plan.photo).toEqual({ x: 90, y: 90, width: 1500, height: 1000 });
    expect(plan.frameRadius).toBe(20);
    expect(plan.photoRadius).toBe(0);
  });

  it('rounds the photo’s own corners once the radius is wider than the border', () => {
    const plan = planFrame({ width: 1000, height: 1000 }, { ...base, border: 1, radius: 5 });
    expect(plan.frameRadius).toBe(50);
    expect(plan.photoRadius).toBe(40);
  });

  it('caps the corner radius at a circle', () => {
    const plan = planFrame({ width: 200, height: 100 }, { ...base, border: 0, radius: 50 });
    expect(plan.frameRadius).toBe(50);
    expect(plan.photoRadius).toBe(50);
  });

  it('is the photo unchanged with everything at 0', () => {
    const plan = planFrame(
      { width: 640, height: 480 },
      { ...base, border: 0, space: 0, radius: 0, shadow: 0 },
    );
    expect(plan).toMatchObject({ width: 640, height: 480, frameRadius: 0, shadow: null });
    expect(plan.photo).toEqual({ x: 0, y: 0, width: 640, height: 480 });
  });

  it('paints the frame only when there is a border or a shadow to cast', () => {
    const photo = { width: 640, height: 480 };
    expect(planFrame(photo, { ...base, border: 0, shadow: 0 }).fillFrame).toBe(false);
    expect(planFrame(photo, { ...base, border: 0, shadow: 2 }).fillFrame).toBe(true);
    expect(planFrame(photo, { ...base, border: 1, shadow: 0 }).fillFrame).toBe(true);
  });

  it('describes the shadow in pixels with its opacity', () => {
    const plan = planFrame(
      { width: 400, height: 800 },
      { ...base, shadow: 2.5, shadowOffset: 1, shadowOpacity: 40 },
    );
    expect(plan.shadow).toEqual({ blur: 10, offsetY: 4, color: 'rgba(0, 0, 0, 0.4)' });
  });

  it('works on a one-pixel image and ignores nonsense values', () => {
    const plan = planFrame({ width: 1, height: 1 }, { ...base, border: Number.NaN, space: -5 });
    expect(plan.width).toBe(1);
    expect(plan.height).toBe(1);
  });

  it('grows a large photo by the expected amount at the maximums', () => {
    const plan = planFrame({ width: 8000, height: 6000 }, { ...base, border: 25, space: 30 });
    // 1% = 60 px: border 1500, space 1800 → 6600 added to each dimension.
    expect(plan.width).toBe(8000 + 6600);
    expect(plan.height).toBe(6000 + 6600);
  });
});

function recordPath() {
  const calls: string[] = [];
  const path: PathLike = {
    beginPath: () => calls.push('begin'),
    moveTo: (x, y) => calls.push(`M${x},${y}`),
    lineTo: (x, y) => calls.push(`L${x},${y}`),
    arcTo: (x1, y1, x2, y2, r) => calls.push(`A${x1},${y1},${x2},${y2},${r}`),
    closePath: () => calls.push('Z'),
  };
  return { calls, path };
}

describe('traceRoundedRect', () => {
  it('traces four arcs clockwise from the top edge', () => {
    const { calls, path } = recordPath();
    traceRoundedRect(path, { x: 0, y: 0, width: 100, height: 50 }, 10);
    expect(calls).toEqual([
      'begin',
      'M10,0',
      'A100,0,100,50,10',
      'A100,50,0,50,10',
      'A0,50,0,0,10',
      'A0,0,100,0,10',
      'Z',
    ]);
  });

  it('draws straight corners at radius 0 and clamps an oversized radius', () => {
    const square = recordPath();
    traceRoundedRect(square.path, { x: 5, y: 5, width: 10, height: 10 }, 0);
    expect(square.calls).toEqual(['begin', 'M5,5', 'L15,5', 'L15,15', 'L5,15', 'Z']);
    const pill = recordPath();
    traceRoundedRect(pill.path, { x: 0, y: 0, width: 100, height: 20 }, 500);
    expect(pill.calls[1]).toBe('M10,0');
  });
});
