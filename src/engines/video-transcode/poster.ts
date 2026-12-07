/**
 * A small still of a clip's first frame, decoded with WebCodecs from the file's own first sample:
 * no <video> element, so a file this browser cannot decode costs nothing and says nothing.
 * Browser only (window or worker).
 */
import type { ByteSource } from '@/engines/media-container';
import { releaseCanvas } from '@/lib/files';
import type { Demuxed } from './demux';
import { fitSize, frameTransform, shownSize } from './geometry';
import { SampleReader } from './mux';
import { presentationTime } from './timeline';
import { release } from './transcode';

/** How long the decoder may take over one frame before the clip goes without a still. */
const POSTER_MS = 4000;

/**
 * The first frame of a demuxed clip as a JPEG no larger than `maxSide` on its long side, turned
 * the way the file says to show it. Null where this browser cannot decode it.
 */
export async function clipPoster(
  source: ByteSource,
  demuxed: Demuxed,
  maxSide: number,
): Promise<Blob | null> {
  const track = demuxed.video;
  const video = demuxed.facts.video;
  if (!track || !video || track.table.count === 0 || !track.table.sync[0]) return null;
  if (typeof VideoDecoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  const config: VideoDecoderConfig = {
    codec: track.codec,
    codedWidth: video.width,
    codedHeight: video.height,
    ...(track.description ? { description: track.description } : {}),
  };
  const supported = await VideoDecoder.isConfigSupported(config).then(
    (result) => result.supported === true,
    () => false,
  );
  if (!supported) return null;
  let picture: VideoFrame | null = null;
  let failed = false;
  const decoder = new VideoDecoder({
    output: (frame) => {
      if (picture) frame.close();
      else picture = frame;
    },
    error: () => {
      failed = true;
    },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let canvas: OffscreenCanvas | null = null;
  try {
    decoder.configure(config);
    const table = track.table;
    const data = await new SampleReader(source).read(table.offset[0] ?? 0, table.size[0] ?? 0);
    decoder.decode(
      new EncodedVideoChunk({
        type: 'key',
        timestamp: Math.round(presentationTime(table, 0) * 1e6),
        data,
      }),
    );
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, POSTER_MS);
    });
    await Promise.race([decoder.flush(), late]).catch(() => undefined);
    const frame = picture as VideoFrame | null;
    if (failed || !frame) return null;
    const shown = shownSize(video.width, video.height, video.rotation);
    const size = fitSize(shown, { width: maxSide, height: maxSide });
    const transform = frameTransform({
      width: video.width,
      height: video.height,
      sourceRotation: video.rotation,
      rotate: 0,
      flip: 'none',
      crop: null,
      size,
    });
    canvas = new OffscreenCanvas(transform.width, transform.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.setTransform(...transform.matrix);
    context.drawImage(frame, 0, 0, transform.dw, transform.dh);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    releaseCanvas(canvas);
    (picture as VideoFrame | null)?.close();
    release(decoder);
  }
}
