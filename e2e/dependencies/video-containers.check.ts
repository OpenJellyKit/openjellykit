// Writing MP4 and WebM around encoded frames, and reading the MP4 back. The
// frames are stand-in bytes: the muxers do not decode what they are given.
export const runsIn = ['browser', 'node'] as const;

const FRAMES = 3;

export const expected = {
  mp4: {
    isom: true,
    // mp4box spells out the profile, level and bit depth, then the colour fields.
    codec: 'vp09.00.10.08',
    width: 64,
    height: 48,
    samples: FRAMES,
    durationSeconds: 0.1,
  },
  webmHeader: [0x1a, 0x45, 0xdf, 0xa3],
  webmDocType: true,
};

const frame = (index: number) => new Uint8Array(32).fill(index + 1);

export default async function check() {
  const { Muxer: Mp4Muxer, ArrayBufferTarget: Mp4Target } = await import('mp4-muxer');
  const mp4 = new Mp4Muxer({
    target: new Mp4Target(),
    video: { codec: 'vp9', width: 64, height: 48 },
    fastStart: 'in-memory',
  });
  for (let i = 0; i < FRAMES; i += 1) {
    mp4.addVideoChunkRaw(frame(i), i === 0 ? 'key' : 'delta', (i * 1e6) / 30, 1e6 / 30, {
      decoderConfig: {
        codec: 'vp09.00.10.08',
        codedWidth: 64,
        codedHeight: 48,
        colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      },
    });
  }
  mp4.finalize();

  const { createFile, MP4BoxBuffer } = await import('mp4box');
  const file = createFile();
  const info = await new Promise<NonNullable<Parameters<NonNullable<typeof file.onReady>>[0]>>(
    (resolve, reject) => {
      file.onReady = resolve;
      file.onError = (_module, message) => reject(new Error(message));
      file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(mp4.target.buffer, 0));
      file.flush();
    },
  );
  const track = info.videoTracks[0];

  const { Muxer: WebmMuxer, ArrayBufferTarget: WebmTarget } = await import('webm-muxer');
  const webm = new WebmMuxer({
    target: new WebmTarget(),
    video: { codec: 'V_VP9', width: 64, height: 48 },
  });
  for (let i = 0; i < FRAMES; i += 1) {
    webm.addVideoChunkRaw(frame(i), i === 0 ? 'key' : 'delta', (i * 1e6) / 30);
  }
  webm.finalize();
  const webmBytes = new Uint8Array(webm.target.buffer);

  return {
    mp4: {
      isom: info.brands.includes('isom'),
      codec: track?.codec.split('.').slice(0, 4).join('.'),
      width: track?.video?.width,
      height: track?.video?.height,
      samples: track?.nb_samples,
      durationSeconds: Math.round((info.duration / info.timescale) * 100) / 100,
    },
    webmHeader: [...webmBytes.slice(0, 4)],
    webmDocType: new TextDecoder().decode(webmBytes.slice(0, 64)).includes('webm'),
  };
}
