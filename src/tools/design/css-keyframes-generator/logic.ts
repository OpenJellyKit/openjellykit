import { num } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { DEFAULT_FRAMES, type Options } from './options';
import { s } from './strings';

export const MAX_FRAMES = 12;

/** One keyframe. Offset is a whole percentage of the timeline. */
export type Frame = {
  offset: number;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
  /** `#rrggbb`. */
  color: string;
};

export const LIMITS = {
  x: { min: -300, max: 300 },
  y: { min: -300, max: 300 },
  scale: { min: 0, max: 3 },
  rotate: { min: -720, max: 720 },
  opacity: { min: 0, max: 1 },
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const FLOAT = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

function readNumber(text: string | undefined, fallback: number, min: number, max: number): number {
  if (text === undefined || !FLOAT.test(text)) return fallback;
  return clamp(Number(text), min, max);
}

/**
 * Reads the compact keyframe list kept in the page address:
 * `offset:x,y,scale,rotate,opacity,rrggbb` per frame, separated by `;`. Values
 * outside the ranges are clamped, unreadable values take the identity, a
 * repeated offset keeps the last frame, and fewer than two readable frames
 * fall back to the tool's starting animation.
 */
export function parseFrames(text: string): Frame[] {
  const byOffset = new Map<number, Frame>();
  for (const entry of text.split(';').slice(0, 100)) {
    const match = /^(\d{1,3}):(.*)$/.exec(entry.trim());
    if (!match) continue;
    const offset = Number(match[1]);
    if (offset > 100) continue;
    const [x, y, scale, rotate, opacity, color] = (match[2] ?? '').split(',');
    byOffset.set(offset, {
      offset,
      x: readNumber(x, 0, LIMITS.x.min, LIMITS.x.max),
      y: readNumber(y, 0, LIMITS.y.min, LIMITS.y.max),
      scale: readNumber(scale, 1, LIMITS.scale.min, LIMITS.scale.max),
      rotate: readNumber(rotate, 0, LIMITS.rotate.min, LIMITS.rotate.max),
      opacity: readNumber(opacity, 1, LIMITS.opacity.min, LIMITS.opacity.max),
      color: /^[0-9a-f]{6}$/i.test(color ?? '') ? `#${(color ?? '').toLowerCase()}` : '#0b7c78',
    });
  }
  const frames = [...byOffset.values()].sort((a, b) => a.offset - b.offset).slice(0, MAX_FRAMES);
  return frames.length >= 2 || text === DEFAULT_FRAMES ? frames : parseFrames(DEFAULT_FRAMES);
}

export function serializeFrames(frames: readonly Frame[]): string {
  return [...frames]
    .sort((a, b) => a.offset - b.offset)
    .map(
      (f) =>
        code`${f.offset}:${num(f.x)},${num(f.y)},${num(f.scale)},${num(f.rotate)},${num(f.opacity)},${f.color.slice(1)}`,
    )
    .join(';');
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixColor(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const parts = [0, 1, 2].map((i) =>
    Math.round(lerp(channel(a, i), channel(b, i), t))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${parts.join('')}`;
}

/**
 * Adds a keyframe in the middle of the widest gap, with values halfway between
 * its neighbours, and returns the new list with the new frame's index.
 */
export function addFrame(frames: readonly Frame[]): { frames: Frame[]; index: number } | null {
  if (frames.length >= MAX_FRAMES) return null;
  const sorted = [...frames].sort((a, b) => a.offset - b.offset);
  let best = -1;
  let width = 1;
  for (let i = 0; i < sorted.length - 1; i++) {
    const gap = (sorted[i + 1]?.offset ?? 0) - (sorted[i]?.offset ?? 0);
    if (gap > width) {
      width = gap;
      best = i;
    }
  }
  const before = sorted[best];
  const after = sorted[best + 1];
  if (!before || !after) return null;
  const offset = Math.round((before.offset + after.offset) / 2);
  const t = (offset - before.offset) / (after.offset - before.offset);
  const frame: Frame = {
    offset,
    x: Math.round(lerp(before.x, after.x, t)),
    y: Math.round(lerp(before.y, after.y, t)),
    scale: Math.round(lerp(before.scale, after.scale, t) * 100) / 100,
    rotate: Math.round(lerp(before.rotate, after.rotate, t)),
    opacity: Math.round(lerp(before.opacity, after.opacity, t) * 100) / 100,
    color: mixColor(before.color, after.color, t),
  };
  const next = [...sorted, frame].sort((a, b) => a.offset - b.offset);
  return { frames: next, index: next.indexOf(frame) };
}

export function removeFrame(frames: readonly Frame[], index: number): Frame[] {
  if (frames.length <= 2) return [...frames];
  return frames.filter((_, i) => i !== index);
}

/**
 * Changes one frame. A new offset that another frame already has moves to the
 * nearest free percentage, so no two frames share a place on the timeline.
 * Returns the list in timeline order and where the changed frame ended up.
 */
export function updateFrame(
  frames: readonly Frame[],
  index: number,
  change: Partial<Frame>,
): { frames: Frame[]; index: number } {
  const current = frames[index];
  if (!current) return { frames: [...frames], index };
  const updated: Frame = { ...current, ...change };
  if (change.offset !== undefined) {
    const taken = new Set(frames.filter((_, i) => i !== index).map((f) => f.offset));
    const wanted = clamp(Math.round(change.offset), 0, 100);
    let offset = wanted;
    for (let step = 0; step <= 100 && taken.has(offset); step++) {
      const up = wanted + step;
      const down = wanted - step;
      if (down >= 0 && !taken.has(down)) offset = down;
      else if (up <= 100 && !taken.has(up)) offset = up;
    }
    updated.offset = offset;
  }
  const next = frames
    .map((f, i) => (i === index ? updated : f))
    .sort((a, b) => a.offset - b.offset);
  return { frames: next, index: next.indexOf(updated) };
}

/** What the transform functions are, the same list in every frame so they interpolate one by one. */
function transformParts(frames: readonly Frame[]) {
  return {
    translate: frames.some((f) => f.x !== 0 || f.y !== 0),
    rotate: frames.some((f) => f.rotate !== 0),
    scale: frames.some((f) => f.scale !== 1),
  };
}

export function transformOf(frame: Frame, parts: ReturnType<typeof transformParts>): string {
  const list: string[] = [];
  if (parts.translate) list.push(code`translate(${num(frame.x)}px, ${num(frame.y)}px)`);
  if (parts.rotate) list.push(code`rotate(${num(frame.rotate)}deg)`);
  if (parts.scale) list.push(code`scale(${num(frame.scale)})`);
  return list.length > 0 ? list.join(' ') : 'none';
}

type Animated = Pick<Options, 'useTransform' | 'useOpacity' | 'useColor'>;

/** The declarations of each frame, as property maps in timeline order. */
export function frameDeclarations(
  frames: readonly Frame[],
  animated: Animated,
): { offset: number; properties: Record<string, string> }[] {
  const parts = transformParts(frames);
  return frames.map((frame) => {
    const properties: Record<string, string> = {};
    if (animated.useTransform) properties.transform = transformOf(frame, parts);
    if (animated.useOpacity) properties.opacity = num(frame.opacity);
    if (animated.useColor) properties['background-color'] = frame.color;
    return { offset: frame.offset, properties };
  });
}

const RESERVED = new Set([
  'none',
  'initial',
  'inherit',
  'unset',
  'revert',
  'revert-layer',
  'default',
  // Keywords of the other animation properties: the shorthand matches them first,
  // so an animation named after one breaks the whole declaration.
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'step-start',
  'step-end',
  'infinite',
  'normal',
  'reverse',
  'alternate',
  'alternate-reverse',
  'forwards',
  'backwards',
  'both',
  'running',
  'paused',
]);

export function checkName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Za-z_][\w-]*$/.test(trimmed)) throw new ToolError(s.badName);
  if (RESERVED.has(trimmed.toLowerCase())) throw new ToolError(s.reservedName(trimmed));
  return trimmed;
}

const NUMBER = String.raw`([+-]?(?:\d+(?:\.\d+)?|\.\d+))`;
const BEZIER = new RegExp(
  String.raw`^cubic-bezier\(\s*${NUMBER}\s*,\s*${NUMBER}\s*,\s*${NUMBER}\s*,\s*${NUMBER}\s*\)$`,
  'i',
);

/** The timing function to write: a keyword, or a checked and tidied cubic-bezier(). */
export function easingOf(options: Pick<Options, 'easing' | 'customEasing'>): string {
  if (options.easing !== 'custom') return options.easing;
  const match = BEZIER.exec(options.customEasing.trim().slice(0, 120));
  if (!match) throw new ToolError(s.badEasing, { detail: s.badEasingDetail });
  const [x1, y1, x2, y2] = match.slice(1, 5).map(Number) as [number, number, number, number];
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    throw new ToolError(s.badEasing, { detail: s.badEasingDetail });
  }
  return code`cubic-bezier(${num(x1, 3)}, ${num(y1, 3)}, ${num(x2, 3)}, ${num(y2, 3)})`;
}

/** The whole stylesheet: the @keyframes block and a class that plays it. */
export function buildCss(options: Options): string {
  const name = checkName(options.name);
  const easing = easingOf(options);
  const frames = parseFrames(options.frames);
  const blocks = frameDeclarations(frames, options).map(({ offset, properties }) => {
    const body = Object.entries(properties)
      .map(([property, value]) => code`    ${property}: ${value};`)
      .join('\n');
    return code`  ${offset}% {\n${body}\n  }`;
  });
  const iterations = options.infinite ? 'infinite' : String(options.iterations);
  return [
    code`@keyframes ${name} {`,
    blocks.join('\n'),
    '}',
    '',
    code`.animated {`,
    code`  animation: ${name} ${options.duration}ms ${easing} ${options.delay}ms ${iterations} ${options.direction} ${options.fillMode};`,
    '}',
  ].join('\n');
}

/**
 * The same animation for the Web Animations API, used by the preview. CSS
 * applies animation-timing-function between each pair of keyframes, so the
 * easing goes on every keyframe rather than on the whole iteration.
 */
export function webAnimation(options: Options): {
  keyframes: Record<string, string | number>[];
  timing: {
    duration: number;
    delay: number;
    iterations: number;
    direction: PlaybackDirection;
    fill: FillMode;
  };
} {
  const easing = easingOf(options);
  const frames = parseFrames(options.frames);
  const keyframes = frameDeclarations(frames, options).map(({ offset, properties }) => {
    const keyframe: Record<string, string | number> = { offset: offset / 100, easing };
    if (properties.transform !== undefined) keyframe.transform = properties.transform;
    if (properties.opacity !== undefined) keyframe.opacity = Number(properties.opacity);
    if (properties['background-color'] !== undefined) {
      keyframe.backgroundColor = properties['background-color'];
    }
    return keyframe;
  });
  return {
    keyframes,
    timing: {
      duration: options.duration,
      delay: options.delay,
      iterations: options.infinite ? Number.POSITIVE_INFINITY : options.iterations,
      direction: options.direction,
      fill: options.fillMode,
    },
  };
}
