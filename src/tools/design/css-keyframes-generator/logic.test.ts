import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  MAX_FRAMES,
  addFrame,
  buildCss,
  checkName,
  easingOf,
  frameDeclarations,
  parseFrames,
  removeFrame,
  serializeFrames,
  updateFrame,
  webAnimation,
  type Frame,
} from './logic';
import { DEFAULT_FRAMES, fields } from './options';
import { s } from './strings';

const defaults = defaultValues(fields);

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

const frame = (offset: number, change: Partial<Frame> = {}): Frame => ({
  offset,
  x: 0,
  y: 0,
  scale: 1,
  rotate: 0,
  opacity: 1,
  color: '#000000',
  ...change,
});

describe('frame text', () => {
  it('reads the default animation and writes it back the same', () => {
    const frames = parseFrames(DEFAULT_FRAMES);
    expect(frames.map((f) => f.offset)).toEqual([0, 60, 100]);
    expect(frames[0]).toEqual({
      offset: 0,
      x: -120,
      y: 0,
      scale: 0.8,
      rotate: 0,
      opacity: 0,
      color: '#0b7c78',
    });
    expect(serializeFrames(frames)).toBe(DEFAULT_FRAMES);
  });

  it('sorts, clamps, fills gaps with identity values and keeps the last repeated offset', () => {
    const frames = parseFrames('100:9999,x,-4,,2,ZZZZZZ;0:1,2,3,4,0.5,ABCDEF;0:5');
    expect(frames).toEqual([
      { offset: 0, x: 5, y: 0, scale: 1, rotate: 0, opacity: 1, color: '#0b7c78' },
      { offset: 100, x: 300, y: 0, scale: 0, rotate: 0, opacity: 1, color: '#0b7c78' },
    ]);
  });

  it('falls back to the starting animation when fewer than two frames can be read', () => {
    expect(parseFrames('')).toEqual(parseFrames(DEFAULT_FRAMES));
    expect(parseFrames('50:1,1,1,1,1,ffffff;101:0;__proto__:1')).toEqual(
      parseFrames(DEFAULT_FRAMES),
    );
  });

  it('keeps at most the frame limit, even from a long hand-made link', () => {
    const text = Array.from({ length: 50 }, (_, i) => `${i}:0`).join(';');
    expect(parseFrames(text)).toHaveLength(MAX_FRAMES);
  });
});

describe('editing frames', () => {
  const base = [
    frame(0, { x: -100, opacity: 0, color: '#000000' }),
    frame(100, { x: 100, color: '#ffffff' }),
  ];

  it('adds a frame halfway through the widest gap with values in between', () => {
    const added = addFrame(base);
    expect(added?.index).toBe(1);
    expect(added?.frames[1]).toEqual({
      offset: 50,
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      opacity: 0.5,
      color: '#808080',
    });
  });

  it('stops adding at the limit or when no gap is left', () => {
    const full = Array.from({ length: MAX_FRAMES }, (_, i) => frame(i * 5));
    expect(addFrame(full)).toBeNull();
    expect(addFrame([frame(0), frame(1)])).toBeNull();
  });

  it('removes a frame but never below two', () => {
    expect(removeFrame([frame(0), frame(50), frame(100)], 1).map((f) => f.offset)).toEqual([
      0, 100,
    ]);
    expect(removeFrame(base, 0)).toHaveLength(2);
  });

  it('moves a frame to the nearest free offset and follows it', () => {
    const three = [frame(0), frame(50), frame(100)];
    const moved = updateFrame(three, 0, { offset: 50 });
    expect(moved.frames.map((f) => f.offset)).toEqual([49, 50, 100]);
    expect(moved.index).toBe(0);
    const past = updateFrame(three, 0, { offset: 80 });
    expect(past.frames.map((f) => f.offset)).toEqual([50, 80, 100]);
    expect(past.index).toBe(1);
    expect(updateFrame(three, 1, { offset: 100 }).frames.map((f) => f.offset)).toEqual([
      0, 99, 100,
    ]);
    expect(updateFrame(three, 2, { offset: 0 }).frames.map((f) => f.offset)).toEqual([0, 1, 50]);
  });
});

describe('declarations', () => {
  it('writes the same transform functions in every frame so they interpolate one by one', () => {
    const out = frameDeclarations([frame(0, { x: 10 }), frame(100, { rotate: 360 })], {
      useTransform: true,
      useOpacity: false,
      useColor: false,
    });
    expect(out[0]?.properties).toEqual({ transform: 'translate(10px, 0px) rotate(0deg)' });
    expect(out[1]?.properties).toEqual({ transform: 'translate(0px, 0px) rotate(360deg)' });
  });

  it('writes none when nothing moves, and only the properties turned on', () => {
    const out = frameDeclarations([frame(0, { opacity: 0 }), frame(100)], {
      useTransform: true,
      useOpacity: true,
      useColor: true,
    });
    expect(out[0]?.properties).toEqual({
      transform: 'none',
      opacity: '0',
      'background-color': '#000000',
    });
  });
});

describe('checks', () => {
  it('takes valid animation names and refuses the rest', () => {
    expect(checkName(' fade_in-2 ')).toBe('fade_in-2');
    expect(message(() => checkName('2fade'))).toBe(s.badName);
    expect(message(() => checkName('a b'))).toBe(s.badName);
    expect(message(() => checkName('x;}body{'))).toBe(s.badName);
    expect(message(() => checkName('None'))).toBe(s.reservedName('None'));
    expect(message(() => checkName('ñ'))).toBe(s.badName);
  });

  it('refuses names the animation shorthand would read as another keyword', () => {
    // In `animation: ease 1200ms ease-out …` the first `ease` is taken as the
    // timing function, so the declaration is invalid and nothing animates.
    for (const name of [
      'ease',
      'Linear',
      'ease-in-out',
      'step-start',
      'infinite',
      'reverse',
      'alternate',
      'forwards',
      'both',
      'paused',
      'running',
      'normal',
    ]) {
      expect(message(() => checkName(name))).toBe(s.reservedName(name));
    }
    expect(checkName('easeful')).toBe('easeful');
  });

  it('reads custom easing and refuses impossible curves', () => {
    expect(easingOf({ easing: 'ease-in', customEasing: '' })).toBe('ease-in');
    expect(easingOf({ easing: 'custom', customEasing: ' cubic-bezier(.3,1.5,.7,1) ' })).toBe(
      'cubic-bezier(0.3, 1.5, 0.7, 1)',
    );
    expect(
      message(() => easingOf({ easing: 'custom', customEasing: 'cubic-bezier(2,0,0,1)' })),
    ).toBe(s.badEasing);
    expect(message(() => easingOf({ easing: 'custom', customEasing: 'bounce' }))).toBe(s.badEasing);
  });
});

describe('output', () => {
  it('builds the default stylesheet', () => {
    expect(buildCss(defaults)).toBe(
      [
        '@keyframes slide-in {',
        '  0% {',
        '    transform: translate(-120px, 0px) scale(0.8);',
        '    opacity: 0;',
        '  }',
        '  60% {',
        '    transform: translate(12px, 0px) scale(1.05);',
        '    opacity: 1;',
        '  }',
        '  100% {',
        '    transform: translate(0px, 0px) scale(1);',
        '    opacity: 1;',
        '  }',
        '}',
        '',
        '.animated {',
        '  animation: slide-in 1200ms ease-out 0ms infinite alternate both;',
        '}',
      ].join('\n'),
    );
  });

  it('writes a fixed count when not repeating forever', () => {
    expect(buildCss({ ...defaults, infinite: false, iterations: 3 })).toContain(
      'slide-in 1200ms ease-out 0ms 3 alternate both;',
    );
  });

  it('gives the preview the same animation with easing on every keyframe', () => {
    const { keyframes, timing } = webAnimation({ ...defaults, useColor: true });
    expect(keyframes[1]).toEqual({
      offset: 0.6,
      easing: 'ease-out',
      transform: 'translate(12px, 0px) scale(1.05)',
      opacity: 1,
      backgroundColor: '#0b7c78',
    });
    expect(timing).toEqual({
      duration: 1200,
      delay: 0,
      iterations: Number.POSITIVE_INFINITY,
      direction: 'alternate',
      fill: 'both',
    });
  });
});
