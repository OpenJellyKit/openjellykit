import { code } from '@/lib/strings';
import { isSequence, judgeGlyph } from './logic';

/** The colour emoji fonts of the common systems, so the grid and the probe draw with the same one. */
export const EMOJI_FONT = code`"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", "Android Emoji", sans-serif`;

const EM = 20;
const WIDTH = 72;
const HEIGHT = 28;

export interface GlyphProbe {
  /** Whether the device draws the emoji as one colour picture. Measured once per emoji. */
  draws(char: string): boolean;
}

/**
 * A probe that draws each emoji on a small canvas, twice, and reads the pixels back
 * (see `judgeGlyph`). Null where the browser gives the page no canvas or refuses to let it
 * read one back.
 */
export function createGlyphProbe(): GlyphProbe | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.font = code`${EM}px ${EMOJI_FONT}`;
    context.textBaseline = 'middle';
    const draw = (char: string, fill: string) => {
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = fill;
      context.fillText(char, 2, HEIGHT / 2);
      return context.getImageData(0, 0, WIDTH, HEIGHT).data;
    };
    // Reading back throws here when the browser forbids it; find out before relying on it.
    draw('A', '#000');
    const known = new Map<string, boolean>();
    return {
      draws(char) {
        const cached = known.get(char);
        if (cached !== undefined) return cached;
        const width = context.measureText(char).width;
        const result = judgeGlyph(
          draw(char, '#ff0000'),
          draw(char, '#0000ff'),
          width,
          EM,
          isSequence(char),
        );
        known.set(char, result);
        return result;
      },
    };
  } catch {
    return null;
  }
}
