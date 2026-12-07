import { encodeGif, type GifFrame } from '@/engines/gif-encode';

/**
 * A small animated GIF made here, for trying the tool: a ball crossing a sky over grass, twelve
 * frames of 80 ms, looping forever.
 */
export async function makeSampleGif(): Promise<Uint8Array> {
  const width = 200;
  const height = 120;
  const frames: GifFrame[] = [];
  for (let n = 0; n < 12; n += 1) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    const cx = 20 + n * 15;
    const cy = 50 - Math.round(25 * Math.sin((Math.PI * n) / 11));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = (y * width + x) * 4;
        const grass = y > 90;
        const ball = (x - cx) ** 2 + (y - cy) ** 2 <= 100;
        rgba[p] = ball ? 240 : grass ? 60 : 90 + Math.round((y / 90) * 80);
        rgba[p + 1] = ball ? 120 : grass ? 150 : 150 + Math.round((y / 90) * 60);
        rgba[p + 2] = ball ? 40 : grass ? 60 : 230;
        rgba[p + 3] = 255;
      }
    }
    frames.push({ rgba, delayMs: 80 });
  }
  return encodeGif(frames, {
    width,
    height,
    colors: 64,
    dither: 'none',
    palette: 'shared',
    plays: 0,
  });
}
