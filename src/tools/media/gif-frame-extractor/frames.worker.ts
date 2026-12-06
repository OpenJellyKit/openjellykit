import { composeGif, frameRgba, readGif } from '@/engines/gif-decode';
import { exposeWorker, transfer } from '@/lib/worker';
import { MAX_FRAMES } from './logic';

export type DecodedFrame = {
  index: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
};

/**
 * Decodes the frames `from` to `to` and hands each to `onFrame` as it is ready, waiting for it to
 * be taken before decoding the next, so only one frame is in flight at a time.
 */
async function extract(
  bytes: Uint8Array,
  range: { from: number; to: number },
  raw: boolean,
  onFrame: (frame: DecodedFrame) => Promise<void>,
): Promise<void> {
  const gif = readGif(bytes, { maxFrames: MAX_FRAMES });
  if (raw) {
    for (let index = range.from; index <= range.to; index += 1) {
      const frame = gif.frames[index];
      if (!frame) break;
      const rgba = frameRgba(frame);
      await onFrame(
        transfer({ index, width: frame.width, height: frame.height, rgba }, [rgba.buffer]),
      );
    }
    return;
  }
  for (const frame of composeGif(gif, range)) {
    await onFrame(
      transfer({ index: frame.index, width: gif.width, height: gif.height, rgba: frame.rgba }, [
        frame.rgba.buffer,
      ]),
    );
  }
}

const api = { extract };
export type FramesWorkerApi = typeof api;
exposeWorker(api);
