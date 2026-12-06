import { GIFEncoder } from 'gifenc';
import { describe, expect, it } from 'vitest';
import { composeGif, readGif } from '@/engines/gif-decode';
import { ToolError } from '@/lib/errors';
import {
  changeSpeed,
  checkRebuild,
  delayGroups,
  describePlan,
  frameOrder,
  frameSites,
  indexFrame,
  openGif,
  outputName,
  planDelays,
  rebuildGif,
  retimeGif,
} from './logic';
import type { Options } from './options';

const options = (patch: Partial<Options> = {}): Options => ({
  speed: 200,
  order: 'forward',
  holdMinimum: true,
  ...patch,
});

const PALETTE = [
  [255, 0, 0],
  [0, 0, 255],
  [0, 255, 0],
  [255, 255, 255],
];

/**
 * A 4 × 3 GIF: a red frame, then a blue frame with a see-through hole, then a green one, with
 * delays 100, 50 and 30 ms and the given loop count (gifenc: 0 forever, -1 none, n repeats).
 */
function makeGif(repeat = 0, delays = [100, 50, 30]): Uint8Array {
  const encoder = GIFEncoder();
  const fill = (index: number) => new Uint8Array(12).fill(index);
  encoder.writeFrame(fill(0), 4, 3, { palette: PALETTE, delay: delays[0], repeat });
  const holed = fill(1);
  holed[5] = 3;
  encoder.writeFrame(holed, 4, 3, {
    palette: PALETTE,
    delay: delays[1],
    transparent: true,
    transparentIndex: 3,
    dispose: 1,
  });
  encoder.writeFrame(fill(2), 4, 3, { palette: PALETTE, delay: delays[2], dispose: 2 });
  encoder.finish();
  return encoder.bytes();
}

/** A GIF87a of 2 × 1 with two frames and no control extensions, built by hand. */
function makeGif87(): Uint8Array {
  const bytes = [...new TextEncoder().encode('GIF87a'), 2, 0, 1, 0, 0x80, 0, 0];
  bytes.push(0, 0, 0, 255, 255, 255);
  // Each frame: two pixels as literal codes after a clear code (min code size 2: clear 4, end 5).
  const frame = (a: number, b: number) => {
    bytes.push(0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0, 2);
    const codes = [4, a, b, 5];
    let datum = 0;
    let bits = 0;
    const data: number[] = [];
    for (const code of codes) {
      datum |= code << bits;
      bits += 3;
      while (bits >= 8) {
        data.push(datum & 0xff);
        datum >>>= 8;
        bits -= 8;
      }
    }
    if (bits > 0) data.push(datum & 0xff);
    bytes.push(data.length, ...data, 0);
  };
  frame(0, 1);
  frame(1, 0);
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

describe('frameOrder', () => {
  it('keeps, reverses or bounces the frames', () => {
    expect(frameOrder(4, 'forward')).toEqual([0, 1, 2, 3]);
    expect(frameOrder(4, 'reverse')).toEqual([3, 2, 1, 0]);
    expect(frameOrder(4, 'pingpong')).toEqual([0, 1, 2, 3, 2, 1]);
  });

  it('bounces two frames without repeating an end', () => {
    expect(frameOrder(2, 'pingpong')).toEqual([0, 1]);
    expect(frameOrder(3, 'pingpong')).toEqual([0, 1, 2, 1]);
  });
});

describe('planDelays', () => {
  it('halves the delays at 200%', () => {
    const plan = planDelays([100, 60, 40], options());
    expect(plan.delaysCs).toEqual([5, 3, 2]);
    expect(plan.rounded).toBe(0);
    expect(plan.shownMs).toBe(100);
    expect(plan.fps).toBe(30);
  });

  it('doubles them at 50%', () => {
    expect(planDelays([100, 70], options({ speed: 50 })).delaysCs).toEqual([20, 14]);
  });

  it('rounds to hundredths and reports by how much', () => {
    const plan = planDelays([100, 100], options({ speed: 300 }));
    expect(plan.delaysCs).toEqual([3, 3]);
    expect(plan.rounded).toBe(2);
    expect(plan.worstRoundingMs).toBeCloseTo(3.333, 3);
  });

  it('holds delays at 20 ms by default and counts them', () => {
    const plan = planDelays([100, 30], options({ speed: 1000 }));
    expect(plan.delaysCs).toEqual([2, 2]);
    expect(plan.held).toBe(2);
    expect(plan.tooFast).toBe(0);
  });

  it('leaves too-fast delays when asked, and warns that browsers slow them', () => {
    const plan = planDelays([100, 30], options({ speed: 1000, holdMinimum: false }));
    expect(plan.delaysCs).toEqual([1, 1]);
    expect(plan.tooFast).toBe(2);
    // Shown at 100 ms each, so the "faster" GIF lasts 200 ms where the original lasted 130.
    expect(plan.shownMs).toBe(200);
    expect(describePlan(plan).summary?.tone).toBe('warn');
  });

  it('starts from what browsers show for delays under 20 ms', () => {
    const plan = planDelays([0, 10, 20], options({ speed: 100 }));
    expect(plan.delaysCs).toEqual([10, 10, 2]);
    expect(plan.shortInput).toBe(2);
  });

  it('holds very long delays at the longest a GIF stores', () => {
    const plan = planDelays([600_000], options({ speed: 10 }));
    expect(plan.delaysCs).toEqual([65_535]);
    expect(plan.atCeiling).toBe(1);
  });

  it('follows the new order', () => {
    const plan = planDelays([100, 200, 300], options({ speed: 100, order: 'pingpong' }));
    expect(plan.order).toEqual([0, 1, 2, 1]);
    expect(plan.delaysCs).toEqual([10, 20, 30, 20]);
  });

  it('refuses a speed out of range', () => {
    for (const speed of [0, 9, 1001, Number.NaN]) {
      expect(() => planDelays([100], options({ speed }))).toThrow(
        'Choose a speed from 10% to 1,000%.',
      );
    }
  });
});

describe('delayGroups and describePlan', () => {
  it('lists delays most frequent first', () => {
    expect(delayGroups([50, 20, 50, 30, 20, 50])).toEqual([
      { ms: 50, count: 3 },
      { ms: 20, count: 2 },
      { ms: 30, count: 1 },
    ]);
  });

  it('says whether the pixels are kept or rebuilt', () => {
    const kept = describePlan(planDelays([100, 100], options()));
    const rebuilt = describePlan(planDelays([100, 100], options({ order: 'reverse' })));
    const notes = (readout: typeof kept) =>
      readout.sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
    expect(notes(kept)[0]).toMatch(/^Only the delays change/);
    expect(notes(rebuilt)[0]).toMatch(/^Reordering needs every frame/);
    expect(kept.summary?.text).toBe('One play will last 0.1 s, about 20 frames a second.');
  });
});

describe('openGif', () => {
  it('reads an animated GIF', () => {
    const gif = openGif(makeGif());
    expect(gif.frames.map((frame) => frame.delayMs)).toEqual([100, 50, 30]);
  });

  it('refuses a GIF with one frame', () => {
    const encoder = GIFEncoder();
    encoder.writeFrame(new Uint8Array(4), 2, 2, { palette: PALETTE });
    encoder.finish();
    expect(() => openGif(encoder.bytes())).toThrow(/single frame/);
  });

  it('refuses a damaged GIF', () => {
    const bytes = makeGif();
    expect(() => openGif(bytes.subarray(0, bytes.length - 20))).toThrow(/This GIF is damaged/);
  });

  it('refuses something that is not a GIF', () => {
    expect(() => openGif(new TextEncoder().encode('not a gif at all'))).toThrow(/not a GIF/);
    expect(() => openGif(new Uint8Array(0))).toThrow(/not a GIF/);
  });
});

describe('retimeGif', () => {
  it('changes only the delay bytes', () => {
    const before = makeGif(3);
    const after = retimeGif(before, [7, 8, 9]);
    expect(after.length).toBe(before.length);
    const changed: number[] = [];
    before.forEach((byte, index) => {
      if (after[index] !== byte) changed.push(index);
    });
    const delayBytes = frameSites(before).flatMap((site) => (site.delay ? [...site.delay] : []));
    expect(delayBytes).toEqual(
      frameSites(before).flatMap((site) =>
        site.control === null ? [] : [site.control + 4, site.control + 5],
      ),
    );
    expect(delayBytes).toHaveLength(6);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((index) => delayBytes.includes(index))).toBe(true);
  });

  it('keeps every frame’s pixels, palette, disposal, transparency and the loop count', () => {
    const before = readGif(makeGif(3));
    const after = readGif(retimeGif(makeGif(3), [7, 8, 9]));
    expect(after.loopCount).toBe(3);
    expect(after.frames.map((frame) => frame.delayMs)).toEqual([70, 80, 90]);
    after.frames.forEach((frame, index) => {
      const original = before.frames[index];
      expect({ ...frame, delayMs: 0 }).toEqual({ ...original, delayMs: 0 });
    });
  });

  it('writes delays up to the 16-bit limit', () => {
    const gif = readGif(retimeGif(makeGif(), [65_535, 256, 1]));
    expect(gif.frames.map((frame) => frame.delayMs)).toEqual([655_350, 2560, 10]);
  });

  it('adds a control extension to frames without one, and marks the file GIF89a', () => {
    const before = makeGif87();
    expect(frameSites(before).map((site) => site.control)).toEqual([null, null]);
    const after = retimeGif(before, [12, 34]);
    expect(String.fromCharCode(...after.subarray(0, 6))).toBe('GIF89a');
    expect(after.length).toBe(before.length + 16);
    const read = readGif(after);
    expect(read.frames.map((frame) => frame.delayMs)).toEqual([120, 340]);
    expect(read.frames.map((frame) => [frame.disposal, frame.transparentIndex])).toEqual([
      [0, null],
      [0, null],
    ]);
    expect([...composeGif(read)].map((frame) => [...frame.rgba])).toEqual(
      [...composeGif(readGif(before))].map((frame) => [...frame.rgba]),
    );
  });

  it('goes through changeSpeed for the kept order', async () => {
    const out = await changeSpeed(makeGif(), options({ speed: 50 }));
    expect(readGif(out).frames.map((frame) => frame.delayMs)).toEqual([200, 100, 60]);
    expect(readGif(out).loopCount).toBe(0);
  });
});

describe('rebuildGif', () => {
  const pictures = (bytes: Uint8Array) =>
    [...composeGif(readGif(bytes))].map((frame) => Array.from(frame.rgba));

  it('reverses the pictures exactly, transparency included, and keeps the loop count', async () => {
    const source = makeGif(2);
    const out = await changeSpeed(source, options({ order: 'reverse', speed: 100 }));
    const gif = readGif(out);
    expect(gif.loopCount).toBe(2);
    expect(gif.frames.map((frame) => frame.delayMs)).toEqual([30, 50, 100]);
    expect(pictures(out)).toEqual(pictures(source).reverse());
    // The hole in the blue frame shows the red frame under it, as a viewer saw it.
    const middle = pictures(out)[1] ?? [];
    expect(middle.slice(20, 24)).toEqual([255, 0, 0, 255]);
  });

  it('keeps a frame’s see-through pixels see-through', async () => {
    const encoder = GIFEncoder();
    encoder.writeFrame(new Uint8Array([0, 3, 3, 0]), 2, 2, {
      palette: PALETTE,
      delay: 100,
      transparent: true,
      transparentIndex: 3,
      dispose: 2,
      repeat: -1,
    });
    encoder.writeFrame(new Uint8Array([1, 1, 1, 1]), 2, 2, { palette: PALETTE, delay: 100 });
    encoder.finish();
    const source = encoder.bytes();
    const out = await rebuildGif(source, [1, 0], [10, 10]);
    const gif = readGif(out);
    expect(gif.loopCount).toBeNull();
    expect(pictures(out)).toEqual(pictures(source).reverse());
    expect((pictures(out)[1] ?? []).slice(4, 8)).toEqual([0, 0, 0, 0]);
  });

  it('plays ping-pong with each frame’s own delay', async () => {
    const source = makeGif();
    const out = await changeSpeed(source, options({ order: 'pingpong', speed: 100 }));
    const original = pictures(source);
    expect(pictures(out)).toEqual([original[0], original[1], original[2], original[1]]);
    expect(readGif(out).frames.map((frame) => frame.delayMs)).toEqual([100, 50, 30, 50]);
    // makeGif loops forever (a stored count of 0), and so does the rebuilt file.
    expect(readGif(out).loopCount).toBe(0);
  });

  it('reports progress and stops when cancelled', async () => {
    const seen: number[] = [];
    await rebuildGif(makeGif(), [2, 1, 0], [5, 5, 5], {
      onProgress: (done, total) => seen.push(done / total),
    });
    expect(seen.at(-1)).toBe(1);
    const controller = new AbortController();
    controller.abort();
    await expect(
      rebuildGif(makeGif(), [2, 1, 0], [5, 5, 5], { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses frames that would take too much memory', () => {
    expect(() => checkRebuild({ frames: new Array(1000), width: 400, height: 400 })).toThrow(
      'Rebuilding 1,000 frames of 400 × 400 pixels needs more memory than this tool will use. Keep the order as it is to change only the speed, or use a shorter GIF.',
    );
    expect(() => checkRebuild({ frames: new Array(10), width: 400, height: 400 })).not.toThrow();
  });
});

describe('indexFrame', () => {
  const gradient = (count: number, transparentEvery = 0) => {
    const rgba = new Uint8Array(count * 4);
    for (let p = 0; p < count; p += 1) {
      rgba.set(
        [p & 0xff, (p >> 8) & 0xff, 7, transparentEvery && p % transparentEvery === 0 ? 0 : 255],
        p * 4,
      );
    }
    return rgba;
  };
  const fakeQuantize = (_rgba: Uint8Array, colors: number) =>
    Array.from({ length: colors }, (_, index) => [index, 0, 7]);

  it('keeps up to 256 colours exactly', () => {
    const frame = indexFrame(gradient(256), 16, 16, fakeQuantize);
    expect(frame.palette).toHaveLength(256);
    expect(frame.transparentIndex).toBeNull();
    expect(frame.palette[frame.indices[200] ?? 0]).toEqual([200, 0, 7]);
  });

  it('gives transparency an entry of its own', () => {
    const frame = indexFrame(gradient(100, 10), 10, 10, fakeQuantize);
    expect(frame.transparentIndex).toBe(90);
    expect(frame.indices[0]).toBe(90);
    expect(frame.indices[20]).toBe(90);
    expect(frame.palette[frame.indices[11] ?? 0]).toEqual([11, 0, 7]);
  });

  it('reduces busier frames to 256, or 255 and a see-through entry', () => {
    const busy = indexFrame(gradient(1024), 32, 32, fakeQuantize);
    expect(busy.palette).toHaveLength(256);
    expect(busy.transparentIndex).toBeNull();
    const holed = indexFrame(gradient(1024, 2), 32, 32, fakeQuantize);
    expect(holed.palette).toHaveLength(256);
    expect(holed.transparentIndex).toBe(255);
    expect(holed.indices[0]).toBe(255);
    expect(holed.indices[1]).toBeLessThan(255);
  });

  it('counts a frame of exactly 256 colours plus transparency as too many', () => {
    const rgba = new Uint8Array(257 * 4);
    for (let p = 0; p < 256; p += 1) rgba.set([p, 1, 2, 255], p * 4);
    const frame = indexFrame(rgba, 257, 1, fakeQuantize);
    expect(frame.transparentIndex).toBe(255);
  });
});

describe('retimeGif on unusual block layouts', () => {
  // A 2 × 1 picture with a two-colour global table; each image is two pixels of LZW data.
  const head = (version = '89a') => [
    ...new TextEncoder().encode(`GIF${version}`),
    ...[2, 0, 1, 0, 0x80, 0, 0],
    ...[0, 0, 0, 255, 255, 255],
  ];
  const image = [0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  const control = (cs: number, flags = 0, transparent = 0) => [
    ...[0x21, 0xf9, 4, flags],
    ...[cs & 0xff, cs >> 8, transparent, 0],
  ];
  const netscape = [0x21, 0xff, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, 0, 0, 0];
  const comment = [0x21, 0xfe, 3, 65, 66, 67, 0];
  const plainText = [0x21, 0x01, 12, ...new Array<number>(12).fill(0), 2, 65, 65, 0];
  const oddPlaces = [
    ...head(),
    ...comment,
    ...control(5),
    ...plainText,
    ...image,
    ...netscape,
    ...control(6),
    ...comment,
    ...image,
    ...control(9),
    0x3b,
  ];

  const layouts: Record<string, number[]> = {
    'a control block before each frame': [
      ...head(),
      ...control(5),
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'a full control block, then one cut to 3 bytes': [
      ...head(),
      ...control(5, 1, 1),
      ...[0x21, 0xf9, 3, 0, 7, 0, 0],
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'a control block of 3 bytes': [
      ...head(),
      ...[0x21, 0xf9, 3, 1, 7, 0, 0],
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'a control block split over two sub-blocks': [
      ...head(),
      ...[0x21, 0xf9, 2, 1, 7, 2, 0, 1, 0],
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'a control block longer than 4 bytes': [
      ...head(),
      ...[0x21, 0xf9, 6, 1, 7, 0, 1, 9, 9, 0],
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'an empty control block': [...head(), ...control(5), ...image, 0x21, 0xf9, 0, ...image, 0x3b],
    'two control blocks before one frame': [
      ...head(),
      ...control(5),
      ...control(9, 4),
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'comment, plain-text and loop blocks in odd places, and a control block with no frame after':
      oddPlaces,
    'an application block with no data': [
      ...head(),
      ...[0x21, 0xff, 0],
      ...control(5),
      ...image,
      ...control(6),
      ...image,
      0x3b,
    ],
    'junk after the trailer': [
      ...head(),
      ...control(5),
      ...image,
      ...control(6),
      ...image,
      ...[0x3b, 1, 2, 0x2c],
    ],
    'a local colour table and no image data': [
      ...head(),
      ...control(5),
      ...image,
      ...control(6),
      ...[0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0x80, 0, 0, 0, 1, 2, 3, 2, 0],
      0x3b,
    ],
    'an interlaced frame': [
      ...head(),
      ...control(5),
      ...image,
      ...control(6),
      ...[0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0x40, 2, 2, 0x44, 0x01, 0],
      0x3b,
    ],
    'GIF87a with no control blocks': [...head('87a'), ...image, ...image, 0x3b],
  };

  for (const [name, layout] of Object.entries(layouts)) {
    it(`agrees with readGif for ${name}`, () => {
      const bytes = new Uint8Array(layout);
      const before = openGif(bytes);
      expect(frameSites(bytes)).toHaveLength(before.frames.length);
      const wanted = before.frames.map((_, index) => 11 + index);
      const after = readGif(retimeGif(bytes, wanted));
      expect(after.truncated).toBe(false);
      expect(after.loopCount).toBe(before.loopCount);
      expect(after.frames.map((frame) => frame.delayMs)).toEqual(wanted.map((cs) => cs * 10));
      after.frames.forEach((frame, index) => {
        expect({ ...frame, delayMs: 0 }).toEqual({ ...before.frames[index], delayMs: 0 });
      });
    });
  }

  it('refuses every cut-short copy in words', () => {
    for (let length = 0; length < oddPlaces.length; length += 1) {
      expect(() => openGif(new Uint8Array(oddPlaces.slice(0, length)))).toThrow(ToolError);
    }
  });

  it('refuses a sub-block chain that runs past the end', () => {
    const bytes = [...head(), ...control(5), ...image, ...control(6), ...image.slice(0, 11)];
    expect(() => openGif(new Uint8Array([...bytes, 200, 1, 2]))).toThrow(/This GIF is damaged/);
  });
});

describe('outputName', () => {
  it('names the speed and the order', () => {
    expect(outputName('cat.gif', 200, 'forward')).toBe('cat-200pct.gif');
    expect(outputName('Cat.GIF', 50, 'reverse')).toBe('Cat-reverse-50pct.gif');
    expect(outputName('chat été', 150, 'pingpong')).toBe('chat été-pingpong-150pct.gif');
  });
});
