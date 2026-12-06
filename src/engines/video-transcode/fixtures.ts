/**
 * Test clips for browser tests of the tools on this engine: a real H.264 clip encoded in the page
 * under test (so its pixels are known), and a synthetic one that never needs decoding. Not used
 * by the tools themselves.
 */
import { writeVideoFile } from './write';

/** What `encodeClipInPage` hands back across the page boundary: plain data, bytes as Base64. */
export type EncodedClip = {
  codec: string;
  description: string;
  width: number;
  height: number;
  rate: number;
  chunks: { key: boolean; ts: number; data: string }[];
};

/**
 * Runs inside a page (pass it to Playwright's `page.evaluate` with its options): draws `frames`
 * frames whose left half is red and right half blue, with a white square moving along the top,
 * and encodes them with the page's VideoEncoder, a keyframe every second: as H.264, or as VP9
 * where there is no H.264 encoder (browsers built without patented codecs), so that the picture
 * pipeline can be tested there too. Null where neither encoder exists. Self-contained: it may use
 * nothing from outside itself.
 */
export async function encodeClipInPage(options: {
  width: number;
  height: number;
  frames: number;
  rate: number;
}): Promise<EncodedClip | null> {
  const { width, height, frames, rate } = options;
  if (typeof VideoEncoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  const toBase64 = (bytes: Uint8Array) => {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  for (const codec of ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f', 'vp09.00.10.08']) {
    const avc = codec.startsWith('avc1');
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate: 400_000,
      framerate: rate,
      ...(avc ? { avc: { format: 'avc' as const } } : {}),
    };
    const ok = await VideoEncoder.isConfigSupported(config).then(
      (r) => r.supported === true,
      () => false,
    );
    if (!ok) continue;
    const chunks: EncodedClip['chunks'] = [];
    let description = '';
    let failed = false;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description;
        if (d) {
          const view = ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
            : new Uint8Array(d);
          description = toBase64(view);
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ key: chunk.type === 'key', ts: chunk.timestamp, data: toBase64(data) });
      },
      error: () => {
        failed = true;
      },
    });
    encoder.configure(config);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    for (let i = 0; i < frames; i += 1) {
      context.fillStyle = '#e00000';
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = '#0000e0';
      context.fillRect(width / 2, 0, width / 2, height);
      context.fillStyle = '#ffffff';
      context.fillRect((i * 3) % width, 2, 6, 6);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / rate) });
      if (encoder.state === 'configured') encoder.encode(frame, { keyFrame: i % rate === 0 });
      frame.close();
    }
    if (encoder.state === 'configured') await encoder.flush().catch(() => (failed = true));
    else failed = true;
    if (encoder.state !== 'closed') encoder.close();
    if (!failed && (description || !avc) && chunks.length > 0) {
      return { codec, description, width, height, rate, chunks };
    }
  }
  return null;
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** An MP4 of the clip `encodeClipInPage` made (H.264 or VP9 inside). */
export async function clipFromEncoded(encoded: EncodedClip): Promise<Uint8Array> {
  const vp9 = encoded.codec.startsWith('vp09');
  return writeVideoFile({
    video: {
      spec: { codec: vp9 ? 'vp9' : 'avc', width: encoded.width, height: encoded.height },
      config: {
        codec: encoded.codec,
        ...(encoded.description ? { description: fromBase64(encoded.description) } : {}),
        // VP9 in MP4 must say its colour space; the clip is drawn in sRGB, encoded as BT.709.
        ...(vp9
          ? {
              colorSpace: {
                primaries: 'bt709' as const,
                transfer: 'bt709' as const,
                matrix: 'bt709' as const,
                fullRange: false,
              },
            }
          : {}),
        codedWidth: encoded.width,
        codedHeight: encoded.height,
      },
      samples: encoded.chunks.map((c) => ({
        data: fromBase64(c.data),
        key: c.key,
        pts: c.ts / 1e6,
        duration: 1 / encoded.rate,
      })),
    },
  });
}

const SYNTHETIC_AVCC = [
  1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce,
];

/**
 * An MP4 of `frames` H.264 samples at `rate` that are not real pictures: everything that only
 * copies samples works on it in every browser, and anything that decodes it fails.
 */
export async function syntheticClip(
  frames = 30,
  rate = 30,
  width = 320,
  height = 240,
): Promise<Uint8Array> {
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width, height },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array(SYNTHETIC_AVCC),
        codedWidth: width,
        codedHeight: height,
      },
      samples: Array.from({ length: frames }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 2, i % rate === 0 ? 0x65 : 0x41, i & 0xff]),
        key: i % rate === 0,
        pts: i / rate,
        duration: 1 / rate,
      })),
    },
  });
}
