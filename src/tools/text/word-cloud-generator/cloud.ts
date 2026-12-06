import type { CanvasFactory, StrategyFactory } from 'd3-cloud';
import { seededRandom } from '@/engines/css-effects';
import { throwIfAborted } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import {
  boxInsideShape,
  colorFor,
  FONT_STACKS,
  fontSizes,
  pictureSize,
  rotationFor,
  sizeRange,
  type Placed,
  type WordCount,
} from './logic';
import type { Options } from './options';

export type LayoutOptions = Pick<
  Options,
  'shape' | 'rotation' | 'scale' | 'largest' | 'palette' | 'font' | 'bold' | 'size'
>;

export type Cloud = {
  width: number;
  height: number;
  /**
   * What this layout was made from: the words, and the font they were
   * measured in. The picture, its table and its exports are drawn from these,
   * never from options that have changed since, so they always match.
   */
  words: WordCount[];
  font: Options['font'];
  bold: boolean;
  placed: Placed[];
  /** Words that did not fit, in the order they were tried (most frequent first). */
  missed: WordCount[];
};

const loadCloud = lazyLib(() => import('d3-cloud'));

/** Words placed between two pauses, so a large cloud never holds the page for long. */
const BATCH = 12;

/** How many times a word that does not fit is tried again, a quarter smaller each time. */
const SHRINK_STEPS = 4;

/**
 * Lays the words out with d3-cloud, largest first. The same words, options and
 * seed always give the same cloud. Each word's mask is drawn on a scratch
 * canvas, which `canvas` supplies (the page's own by default).
 */
export async function layoutCloud(
  words: WordCount[],
  options: LayoutOptions,
  seed: number,
  signal?: AbortSignal,
  canvas?: CanvasFactory,
): Promise<Cloud> {
  const { width, height } = pictureSize(options.size);
  const placed: Placed[] = [];
  const missed: WordCount[] = [];
  const made = { width, height, words, font: options.font, bold: options.bold, placed, missed };
  if (words.length === 0) return made;

  const { default: CloudLayout, archimedeanStrategy, rectangularStrategy } = await loadCloud();
  throwIfAborted(signal);

  const random = seededRandom(seed);
  const layout = new CloudLayout().size([width, height]).overflow(false).random(random);
  if (canvas) layout.canvas(canvas);

  const { largest, smallest } = sizeRange(width, height, options.largest);
  const sizes = fontSizes(
    words.map((word) => word.count),
    options.scale,
    largest,
    smallest,
  );
  const font = FONT_STACKS[options.font];
  const weight = options.bold ? 'bold' : 'normal';
  const masked = options.shape !== 'spiral' && options.shape !== 'rectangle';
  const base = options.shape === 'rectangle' ? rectangularStrategy : archimedeanStrategy;
  // Beyond the picture's diagonal from where the search starts, nothing fits.
  const reach = Math.hypot(width, height);

  for (let index = 0; index < words.length; index += 1) {
    if (index % BATCH === 0 && index > 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      throwIfAborted(signal);
    }
    const word = words[index] as WordCount;
    const rotate = rotationFor(options.rotation, random);
    const color = colorFor(options.palette, random);
    // Where the search starts: near the middle, but not always at it.
    const startX = Math.round((random() - 0.5) * (width / 4));
    const startY = Math.round((random() - 0.5) * (height / 4));
    const tryPlace = (size: number) => {
      const sprite = layout.getSprite(word.word, { font, weight, size, rotate, padding: 2 });
      if (!sprite) return null;
      let strategy: StrategyFactory = base;
      let start = { x: startX, y: startY };
      if (masked) {
        const fits = (x: number, y: number) =>
          boxInsideShape(
            options.shape,
            { x0: x + sprite.x0, y0: y + sprite.y0, x1: x + sprite.x1, y1: y + sprite.y1 },
            width,
            height,
          );
        if (!fits(start.x, start.y)) start = { x: 0, y: 0 };
        if (!fits(start.x, start.y)) return null;
        strategy = (initial, context) => {
          const next = base(initial, context);
          return () => {
            for (;;) {
              const candidate = next();
              if (!candidate) return null;
              if (Math.hypot(candidate.x - initial.x, candidate.y - initial.y) > reach) {
                return null;
              }
              if (fits(candidate.x, candidate.y)) return candidate;
            }
          };
        };
      }
      return layout.place(sprite, { ...start, strategy });
    };

    // A word too long for its size is drawn smaller, down to the smallest size,
    // rather than left out at once: the most frequent word may well be long.
    const wanted = sizes[index] ?? smallest;
    let size = wanted;
    let spot = tryPlace(size);
    for (let attempt = 0; !spot && size > smallest && attempt < SHRINK_STEPS; attempt += 1) {
      size = Math.max(smallest, Math.round(size * 0.75));
      spot = tryPlace(size);
    }
    if (!spot) {
      missed.push(word);
      continue;
    }
    placed.push({
      text: word.word,
      count: word.count,
      x: spot.x,
      y: spot.y,
      size: spot.size,
      rotate: spot.rotate,
      color,
      smaller: size < wanted,
    });
  }
  return made;
}
