import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { CanvasLike } from '@/lib/files';
import {
  drawFrame,
  fitText,
  FRAME_KINDS,
  graphemes,
  layoutFrame,
  lidRow,
  MAX_SIDE,
  paintSampleScreen,
  planFrame,
  projectedHeight,
  type Context2D,
  type Rect,
} from './index';

type Call = { name: string; args: unknown[] };

/** A 2D context that records what is drawn; text is 10 units per character. */
function fakeContext() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {};
  const context = new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'measureText') {
        return (text: string) => ({ width: Array.from(text).length * 10 });
      }
      if (key === 'getContext') return undefined;
      return (...args: unknown[]) => {
        calls.push({ name: key, args });
      };
    },
    set(target, key: string, value) {
      target[key] = value;
      calls.push({ name: `set:${key}`, args: [value] });
      return true;
    },
  }) as unknown as Context2D;
  return { context, calls };
}

function fakeCanvasFactory() {
  const made: { width: number; height: number; calls: Call[] }[] = [];
  return {
    made,
    createCanvas: (width: number, height: number) => {
      const { context, calls } = fakeContext();
      const record = { width, height, calls };
      made.push(record);
      return {
        get width() {
          return record.width;
        },
        set width(value: number) {
          record.width = value;
        },
        get height() {
          return record.height;
        },
        set height(value: number) {
          record.height = value;
        },
        getContext: () => context,
      } as unknown as CanvasLike;
    },
  };
}

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-9 &&
  inner.y >= outer.y - 1e-9 &&
  inner.x + inner.width <= outer.x + outer.width + 1e-9 &&
  inner.y + inner.height <= outer.y + outer.height + 1e-9;

describe('layoutFrame', () => {
  it('keeps the screenshot at its own size inside every frame', () => {
    for (const kind of FRAME_KINDS) {
      const layout = layoutFrame({ width: 1440, height: 900 }, { kind, padding: 5, shadow: 40 });
      expect(layout.screen.width).toBe(1440);
      expect(layout.screen.height).toBe(900);
      const all = { x: 0, y: 0, width: layout.width, height: layout.height };
      expect(inside(layout.body, all)).toBe(true);
      if (kind !== 'laptop') expect(inside(layout.screen, layout.body)).toBe(true);
    }
  });

  it('puts a window title bar exactly above the screenshot', () => {
    const layout = layoutFrame({ width: 1000, height: 600 }, { kind: 'mac' });
    expect(layout.unit).toBe(1);
    expect(layout.window?.bar).toBe(32);
    expect(layout.width).toBe(1000);
    expect(layout.height).toBe(632);
    expect(layout.screen).toEqual({ x: 0, y: 32, width: 1000, height: 600 });
    expect(layout.window?.dots.map((dot) => dot.x)).toEqual([20, 40, 60]);
  });

  it('adds padding as a share of the frame width on every side', () => {
    const layout = layoutFrame({ width: 1000, height: 600 }, { kind: 'windows', padding: 10 });
    expect(layout.body.x).toBe(100);
    expect(layout.body.y).toBe(100);
    expect(layout.width).toBe(1200);
    expect(layout.height).toBe(600 + 34 + 200);
  });

  it('scales chrome with the screenshot width, within bounds', () => {
    expect(layoutFrame({ width: 2880, height: 1800 }, { kind: 'mac' }).window?.bar).toBeCloseTo(
      32 * 2.88,
    );
    expect(layoutFrame({ width: 100, height: 100 }, { kind: 'mac' }).unit).toBe(0.4);
    expect(layoutFrame({ width: 9000, height: 100 }, { kind: 'mac' }).unit).toBe(4);
  });

  it('gives Windows three caption buttons flush right', () => {
    const parts = layoutFrame({ width: 1000, height: 500 }, { kind: 'windows' }).window;
    expect(parts?.captions.map((rect) => rect.x)).toEqual([862, 908, 954]);
    expect(parts?.dots).toEqual([]);
    expect(parts?.title?.x).toBe(14);
  });

  it('drops browser controls that do not fit a narrow window, then the address field', () => {
    const wide = layoutFrame({ width: 1280, height: 800 }, { kind: 'browser' }).window;
    expect(wide?.nav).toHaveLength(3);
    expect(wide?.address?.width).toBeGreaterThan(0);
    const narrow = layoutFrame({ width: 100, height: 640 }, { kind: 'browser' }).window;
    expect(narrow?.nav).toHaveLength(0);
    expect(narrow?.address).not.toBeNull();
    const tiny = layoutFrame({ width: 40, height: 40 }, { kind: 'browser' }).window;
    expect(tiny?.address).toBeNull();
    const tinyWindows = layoutFrame({ width: 40, height: 40 }, { kind: 'windows' }).window;
    expect(tinyWindows?.captions).toEqual([]);
  });

  it('frames a portrait phone with buttons on both long edges and the camera at the top', () => {
    const layout = layoutFrame({ width: 1080, height: 2340 }, { kind: 'phone' });
    const parts = layout.phone;
    expect(parts?.buttons).toHaveLength(3);
    expect(parts?.camera.x).toBeCloseTo(layout.screen.x + 540);
    expect(parts?.camera.y).toBeLessThan(layout.screen.y + 100);
    const xs = new Set(parts?.buttons.map((button) => button.x < layout.body.x + 10));
    expect(xs.size).toBe(2);
    expect(layout.screenRadius).toBeGreaterThan(0);
    expect(layout.screenRadius).toBeLessThan(layout.radius);
  });

  it('turns phone parts for a landscape screenshot', () => {
    const layout = layoutFrame({ width: 2340, height: 1080 }, { kind: 'phone' });
    expect(layout.phone?.camera.y).toBeCloseTo(layout.screen.y + 540);
    for (const button of layout.phone?.buttons ?? []) {
      expect(button.width).toBeGreaterThan(button.height);
    }
  });

  it('lays a flat laptop lid on a wider base', () => {
    const layout = layoutFrame({ width: 1000, height: 625 }, { kind: 'laptop', tilt: 0 });
    const parts = layout.laptop;
    expect(parts?.topScale).toBe(1);
    expect(parts?.lidHeight).toBeCloseTo(parts?.lid.height ?? 0);
    expect(parts?.base.width).toBeGreaterThan(parts?.lid.width ?? Infinity);
    expect(parts?.base.y).toBeCloseTo(layout.body.y + (parts?.lidHeight ?? 0));
    expect(layout.width).toBeCloseTo(parts?.base.width ?? 0);
  });

  it('shortens and narrows the top of a tilted lid', () => {
    const flat = layoutFrame({ width: 1000, height: 625 }, { kind: 'laptop', tilt: 0 });
    const tilted = layoutFrame({ width: 1000, height: 625 }, { kind: 'laptop', tilt: 25 });
    expect(tilted.laptop?.lidHeight).toBeLessThan(flat.laptop?.lidHeight ?? 0);
    expect(tilted.laptop?.topScale).toBeLessThan(1);
    expect(tilted.laptop?.topScale).toBeGreaterThan(0.8);
  });

  it('clamps options and rejects a screenshot with no size', () => {
    const wild = layoutFrame(
      { width: 500, height: 500 },
      { kind: 'laptop', tilt: 400, padding: -5, shadow: Number.NaN },
    );
    expect(wild.laptop?.tilt).toBe(40);
    expect(wild.shadow.blur).toBe(0);
    expect(wild.body.y).toBe(0);
    for (const size of [
      { width: 0, height: 10 },
      { width: 10, height: Number.NaN },
      { width: Infinity, height: 10 },
    ]) {
      expect(() => layoutFrame(size, { kind: 'mac' })).toThrow(ToolError);
      expect(() => layoutFrame(size, { kind: 'mac' })).toThrow(
        'The screenshot has no size, so there is nothing to frame.',
      );
    }
  });

  it('grows the shadow with its strength', () => {
    const soft = layoutFrame({ width: 800, height: 600 }, { kind: 'mac', shadow: 20 }).shadow;
    const strong = layoutFrame({ width: 800, height: 600 }, { kind: 'mac', shadow: 100 }).shadow;
    expect(strong.blur).toBeGreaterThan(soft.blur);
    expect(strong.alpha).toBeGreaterThan(soft.alpha);
    expect(strong.alpha).toBeLessThanOrEqual(0.5);
  });
});

describe('perspective', () => {
  it('is the identity with no tilt', () => {
    expect(projectedHeight(500, 0, 1000)).toBeCloseTo(500);
    expect(lidRow(120, 500, 0, 1000)).toEqual({ sourceY: 120, scale: 1 });
  });

  it('maps the drawn top and bottom rows to the lid edges', () => {
    const drawn = projectedHeight(500, 30, 2000);
    expect(drawn).toBeLessThan(500 * Math.cos(Math.PI / 6));
    expect(lidRow(0, 500, 30, 2000).sourceY).toBeCloseTo(0);
    expect(lidRow(drawn, 500, 30, 2000)).toEqual({ sourceY: 500, scale: 1 });
  });

  it('moves monotonically through the lid and narrows towards the top', () => {
    const drawn = projectedHeight(800, 20, 2400);
    let previous = { sourceY: -1, scale: 0 };
    for (let y = 0; y <= drawn; y += drawn / 50) {
      const row = lidRow(y, 800, 20, 2400);
      expect(row.sourceY).toBeGreaterThan(previous.sourceY);
      expect(row.scale).toBeGreaterThanOrEqual(previous.scale);
      previous = row;
    }
  });
});

describe('planFrame', () => {
  it('keeps full resolution when the picture fits', () => {
    const plan = planFrame({ width: 1280, height: 800 }, { kind: 'browser' }, 100_000_000);
    expect(plan.scale).toBe(1);
    expect(plan.width).toBe(1280);
    expect(plan.height).toBe(Math.floor(800 + 52 * 1.28));
  });

  it('scales down to stay within the pixel budget', () => {
    const plan = planFrame(
      { width: 3840, height: 2160 },
      { kind: 'mac', padding: 20 },
      4096 * 4096,
    );
    expect(plan.scale).toBeLessThan(1);
    expect(plan.width * plan.height).toBeLessThanOrEqual(4096 * 4096);
  });

  it('stays within the largest side any browser draws', () => {
    const plan = planFrame({ width: 30_000, height: 200 }, { kind: 'windows' }, 1e12);
    expect(plan.width).toBeLessThanOrEqual(MAX_SIDE);
  });

  it('keeps the off-screen canvas of a tilted lid within the budget and side limit', () => {
    // A full-page capture: the tilted lid looks short, but is drawn flat at full height first.
    const budget = 16_777_216;
    const plan = planFrame({ width: 1440, height: 12_000 }, { kind: 'laptop', tilt: 20 }, budget);
    const lid = plan.layout.laptop?.lid ?? { width: 0, height: 0 };
    const flatW = Math.max(1, Math.round(lid.width * plan.scale));
    const flatH = Math.max(1, Math.round(lid.height * plan.scale));
    expect(flatW * flatH).toBeLessThanOrEqual(budget);

    const tall = planFrame({ width: 1000, height: 30_000 }, { kind: 'laptop', tilt: 30 }, 1e12);
    const tallLid = tall.layout.laptop?.lid ?? { width: 0, height: 0 };
    expect(Math.round(tallLid.height * tall.scale)).toBeLessThanOrEqual(MAX_SIDE);

    const flat = planFrame({ width: 1440, height: 12_000 }, { kind: 'laptop' }, 1e9);
    expect(flat.scale).toBe(1);
  });
});

describe('fitText', () => {
  const measure = (text: string) => Array.from(text).length * 10;

  it('leaves text that fits alone, collapsing whitespace', () => {
    expect(fitText('  example.com\n ', 200, measure)).toBe('example.com');
  });

  it('cuts with an ellipsis', () => {
    expect(fitText('abcdefghij', 60, measure)).toBe('abcde…');
  });

  it('never splits an emoji or a combined letter', () => {
    const family = '\u{1F468}‍\u{1F469}‍\u{1F467}';
    const byGrapheme = (text: string) => graphemes(text).length * 10;
    expect(fitText(`${family}${family}${family}`, 25, byGrapheme)).toBe(`${family}…`);
    expect(fitText('cafe\u0301 au lait', 50, measure)).toBe('caf…');
  });

  it('returns nothing when not even the ellipsis fits, or for empty text', () => {
    expect(fitText('hello', 5, measure)).toBe('');
    expect(fitText('', 100, measure)).toBe('');
    expect(fitText('   ', 100, measure)).toBe('');
  });

  it('handles very long titles quickly', () => {
    const long = 'x'.repeat(100_000);
    expect(fitText(long, 100, measure)).toBe('xxxxxxxxx…');
  });
});

describe('drawFrame', () => {
  it('paints the screenshot once, into the screen rectangle, for every frame', () => {
    for (const kind of FRAME_KINDS) {
      const plan = planFrame({ width: 800, height: 500 }, { kind, shadow: 50, padding: 4 }, 1e8);
      const { context } = fakeContext();
      const painted: Rect[] = [];
      drawFrame(
        context,
        plan,
        { theme: 'dark', title: 'Notes', address: 'example.com', background: '#ffffff' },
        (_context, rect) => painted.push(rect),
      );
      expect(painted).toEqual([plan.layout.screen]);
    }
  });

  it('writes the address and the title, shortened to fit', () => {
    const plan = planFrame({ width: 1000, height: 600 }, { kind: 'browser' }, 1e8);
    const { context, calls } = fakeContext();
    drawFrame(context, plan, { address: 'example.com/a/b' }, () => {});
    const texts = calls.filter((call) => call.name === 'fillText').map((call) => call.args[0]);
    expect(texts).toEqual(['example.com/a/b']);

    const mac = planFrame({ width: 300, height: 200 }, { kind: 'mac' }, 1e8);
    const recorded = fakeContext();
    drawFrame(recorded.context, mac, { title: 'A very long window title indeed' }, () => {});
    const title = recorded.calls.find((call) => call.name === 'fillText')?.args[0];
    expect(String(title).endsWith('…')).toBe(true);
  });

  it('fills the background only when one is given', () => {
    const plan = planFrame({ width: 300, height: 200 }, { kind: 'windows' }, 1e8);
    const clear = fakeContext();
    drawFrame(clear.context, plan, { background: null }, () => {});
    const filled = fakeContext();
    drawFrame(filled.context, plan, { background: '#123456' }, () => {});
    const firstFill = (calls: Call[]) => calls.find((call) => call.name === 'fillRect')?.args;
    expect(firstFill(filled.calls)).toEqual([0, 0, plan.layout.width, plan.layout.height]);
    expect(firstFill(clear.calls)).not.toEqual([0, 0, plan.layout.width, plan.layout.height]);
  });

  it('scales shadows by the output scale, since canvas shadows ignore the transform', () => {
    const plan = planFrame({ width: 4000, height: 3000 }, { kind: 'mac', shadow: 100 }, 1e6);
    const { context, calls } = fakeContext();
    drawFrame(context, plan, {}, () => {});
    const blur = calls.find((call) => call.name === 'set:shadowBlur')?.args[0];
    expect(blur).toBeCloseTo(plan.layout.shadow.blur * plan.scale);
  });

  it('draws a tilted lid off screen and copies it row by row', () => {
    const plan = planFrame({ width: 400, height: 250 }, { kind: 'laptop', tilt: 20 }, 1e8);
    const factory = fakeCanvasFactory();
    const { context, calls } = fakeContext();
    const painted: Rect[] = [];
    drawFrame(context, plan, { bodyColor: '#cccccc' }, (_c, rect) => painted.push(rect), factory);
    expect(factory.made).toHaveLength(1);
    expect(factory.made[0]?.width).toBe(0);
    expect(factory.made[0]?.height).toBe(0);
    const rows = calls.filter((call) => call.name === 'drawImage');
    expect(rows).toHaveLength(Math.round(plan.layout.laptop?.lidHeight ?? 0));
    const widths = rows.map((call) => call.args[7] as number);
    expect(widths[0]).toBeLessThan(widths[widths.length - 1] ?? 0);
    expect(painted[0]).toEqual(plan.layout.laptop?.lidScreen);
  });

  it('draws a sample page in both themes and orientations', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const rect of [
        { x: 0, y: 0, width: 1440, height: 900 },
        { x: 10, y: 10, width: 390, height: 844 },
        { x: 0, y: 0, width: 20, height: 4 },
      ]) {
        const { context, calls } = fakeContext();
        paintSampleScreen(theme)(context, rect);
        expect(calls.filter((call) => call.name === 'fillRect').length).toBeGreaterThan(3);
      }
    }
  });
});
