import { encodeIndexedAnimation, type IndexedFrame, type Palette } from '@/engines/gif-encode';
import { code } from '@/lib/strings';

const WIDTH = 200;
const HEIGHT = 120;
const FRAMES = 16;
/** See-through, ball, ball shade, shadow, ground. */
const PALETTE: Palette = [
  [0, 0, 0],
  [242, 132, 46],
  [196, 84, 26],
  [120, 120, 130],
  [52, 104, 176],
];

/**
 * A sample to try the tool with: a ball bouncing across a see-through background, every frame
 * written whole, as many simple GIF makers write them.
 */
export async function sampleGif(): Promise<File> {
  const frames: IndexedFrame[] = Array.from({ length: FRAMES }, (_, n) => {
    const indices = new Uint8Array(WIDTH * HEIGHT);
    const t = n / FRAMES;
    const cx = 24 + t * (WIDTH - 48);
    const cy = 96 - 70 * Math.abs(Math.sin(t * Math.PI * 2));
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const p = y * WIDTH + x;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= 16 * 16) indices[p] = dx + dy < 8 ? 1 : 2;
        else if (((x - cx) / 18) ** 2 + ((y - 112) / 3) ** 2 <= 1) indices[p] = 3;
        else if (y >= 115) indices[p] = 4;
      }
    }
    return {
      width: WIDTH,
      height: HEIGHT,
      indices,
      palette: PALETTE,
      transparentIndex: 0,
      delayMs: 60,
    };
  });
  const bytes = await encodeIndexedAnimation(frames, { plays: 0 });
  return new File([bytes as Uint8Array<ArrayBuffer>], code`bouncing-ball.gif`, {
    type: 'image/gif',
  });
}
