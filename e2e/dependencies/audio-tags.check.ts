// Audio tags: write an ID3v2 tag in front of three silent MPEG-1 Layer III
// frames (128 kbit/s, 44.1 kHz, stereo: 417 bytes each), then read the tag and
// the stream's format back with music-metadata.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  tagged: true,
  common: { title: 'Sample', artist: 'Someone', year: 2024 },
  format: {
    container: 'MPEG',
    codec: 'MPEG 1 Layer 3',
    sampleRate: 44100,
    bitrate: 128000,
    numberOfChannels: 2,
  },
  notAudio: true,
};

function silentMp3(): ArrayBuffer {
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const bytes = new Uint8Array(frame.length * 3);
  for (let i = 0; i < 3; i += 1) bytes.set(frame, i * frame.length);
  return bytes.buffer;
}

export default async function check() {
  const { ID3Writer } = await import('browser-id3-writer');
  const writer = new ID3Writer(silentMp3());
  writer.setFrame('TIT2', 'Sample').setFrame('TPE1', ['Someone']).setFrame('TYER', 2024);
  const tagged = new Uint8Array(writer.addTag());

  const { parseBuffer } = await import('music-metadata');
  const metadata = await parseBuffer(tagged, { mimeType: 'audio/mpeg', size: tagged.length });
  let notAudio = false;
  try {
    await parseBuffer(new TextEncoder().encode('plain text, not audio'));
  } catch {
    notAudio = true;
  }
  const { container, codec, sampleRate, bitrate, numberOfChannels } = metadata.format;
  return {
    // "ID3" and major version 3, as the writer produces.
    tagged: tagged[0] === 0x49 && tagged[1] === 0x44 && tagged[2] === 0x33 && tagged[3] === 3,
    common: {
      title: metadata.common.title,
      artist: metadata.common.artist,
      year: metadata.common.year,
    },
    format: { container, codec, sampleRate, bitrate, numberOfChannels },
    notAudio,
  };
}
