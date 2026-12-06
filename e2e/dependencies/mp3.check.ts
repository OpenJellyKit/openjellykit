// LAME through its helper, as a tool will call it: the site's own worker loads
// /vendor/mp3/mp3.wasm by URL. A generated tone is encoded and decoded back
// with the browser's own decoder, which must find the same length, channels
// and pitch; the frame headers say the sample rate. music-metadata reads the
// tag frame the helper writes. A cancelled job stops, and jobs started
// together all finish.
export const runsIn = ['browser'] as const;

export const expected = {
  stereo: {
    mp3: { sampleRate: 44100, channels: 2, bitrates: [128], tag: 'Info' },
    decoded: { channels: 2, lengthRight: true, pitchRight: true, rightIsOctaveUp: true },
    progressReachedEnd: true,
  },
  monoVbr: {
    mp3: { sampleRate: 22050, channels: 1, variable: true, tag: 'Xing' },
    decoded: { channels: 1, lengthRight: true, pitchRight: true },
  },
  resampled: { sampleRate: 48000, channels: 1, lengthRight: true },
  metadata: {
    codec: 'MPEG 1 Layer 3',
    sampleRate: 44100,
    numberOfChannels: 2,
    namesLame: true,
    durationRight: true,
  },
  refused: 'MP3 holds one or two channels; this audio has 3.',
  cancelled: 'AbortError',
  together: [1, 2, 1],
};

/** A sine at `pitch` in channel 0, an octave higher in channel 1. */
function tone(seconds: number, sampleRate: number, channels: number, pitch = 440) {
  return Array.from({ length: channels }, (_, channel) => {
    const samples = new Float32Array(Math.round(seconds * sampleRate));
    const frequency = pitch * (channel + 1);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = 0.6 * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
    }
    return samples;
  });
}

/** Rising zero crossings per second, in the middle of the signal (no edges). */
function frequencyOf(samples: Float32Array, sampleRate: number): number {
  const from = Math.floor(samples.length * 0.2);
  const to = Math.floor(samples.length * 0.8);
  let crossings = 0;
  for (let index = from + 1; index < to; index += 1) {
    if (samples[index - 1]! < 0 && samples[index]! >= 0) crossings += 1;
  }
  return (crossings * sampleRate) / (to - from);
}

async function decode(mp3: Uint8Array, sampleRate: number) {
  const context = new OfflineAudioContext(1, 1, sampleRate);
  return context.decodeAudioData(mp3.slice().buffer);
}

/**
 * The browser's decoder may or may not trim the encoder's delay and padding
 * (the tag frame says how much); either way the length is within two frames.
 */
function lengthRight(decodedSeconds: number, seconds: number, frameSeconds: number) {
  return Math.abs(decodedSeconds - seconds) <= 2 * frameSeconds;
}

export default async function check() {
  const { encodeMp3 } = await import('@/lib/vendor/mp3');
  const { readMp3Stream } = await import('@/lib/vendor/mp3-format');
  const { parseBuffer } = await import('music-metadata');

  const progress: number[] = [];
  const stereoTone = tone(3, 44100, 2);
  const stereo = await encodeMp3({
    channels: stereoTone,
    sampleRate: 44100,
    bitrateKbps: 128,
    onProgress: (fraction) => progress.push(fraction),
  });
  const stereoStream = readMp3Stream(stereo)!;
  const stereoDecoded = await decode(stereo, 44100);
  const left = frequencyOf(stereoDecoded.getChannelData(0), stereoDecoded.sampleRate);
  const right = frequencyOf(stereoDecoded.getChannelData(1), stereoDecoded.sampleRate);

  const monoTone = tone(2, 22050, 1, 300);
  const mono = await encodeMp3({ channels: monoTone, sampleRate: 22050, quality: 4 });
  const monoStream = readMp3Stream(mono)!;
  const monoDecoded = await decode(mono, 22050);

  const resampled = await encodeMp3({
    channels: tone(1, 96000, 1),
    sampleRate: 96000,
    bitrateKbps: 96,
  });
  const resampledStream = readMp3Stream(resampled)!;
  const resampledDecoded = await decode(resampled, 48000);

  const metadata = await parseBuffer(stereo, { mimeType: 'audio/mpeg' }, { duration: true });

  let refused = '';
  try {
    await encodeMp3({ channels: tone(0.1, 8000, 3), sampleRate: 8000, bitrateKbps: 32 });
  } catch (error) {
    refused = (error as Error).message;
  }

  const controller = new AbortController();
  const cancelledJob = encodeMp3({
    channels: tone(20, 48000, 2),
    sampleRate: 48000,
    bitrateKbps: 320,
    signal: controller.signal,
    onProgress: () => controller.abort(),
  });
  const cancelled = await cancelledJob.then(
    () => 'finished',
    (error: unknown) => (error as Error).name,
  );

  const together = await Promise.all(
    [1, 2, 1].map((count) =>
      encodeMp3({ channels: tone(0.3, 16000, count), sampleRate: 16000, bitrateKbps: 48 }),
    ),
  );

  return {
    stereo: {
      mp3: {
        sampleRate: stereoStream.sampleRate,
        channels: stereoStream.channels,
        bitrates: stereoStream.bitrates,
        tag: stereoStream.tag?.kind,
      },
      decoded: {
        channels: stereoDecoded.numberOfChannels,
        lengthRight: lengthRight(stereoDecoded.duration, 3, 1152 / 44100),
        pitchRight: Math.abs(left - 440) < 5,
        rightIsOctaveUp: Math.abs(right - 880) < 10,
      },
      progressReachedEnd: progress.at(-1) === 1,
    },
    monoVbr: {
      mp3: {
        sampleRate: monoStream.sampleRate,
        channels: monoStream.channels,
        variable: monoStream.bitrates.length > 1,
        tag: monoStream.tag?.kind,
      },
      decoded: {
        channels: monoDecoded.numberOfChannels,
        lengthRight: lengthRight(monoDecoded.duration, 2, 576 / 22050),
        pitchRight: Math.abs(frequencyOf(monoDecoded.getChannelData(0), 22050) - 300) < 5,
      },
    },
    resampled: {
      sampleRate: resampledStream.sampleRate,
      channels: resampledDecoded.numberOfChannels,
      lengthRight: lengthRight(resampledDecoded.duration, 1, 1152 / 48000),
    },
    metadata: {
      codec: metadata.format.codec,
      sampleRate: metadata.format.sampleRate,
      numberOfChannels: metadata.format.numberOfChannels,
      namesLame: /^LAME ?3\.100/.test(metadata.format.tool ?? ''),
      durationRight: Math.abs((metadata.format.duration ?? 0) - 3) <= 2 * (1152 / 44100),
    },
    refused,
    cancelled,
    together: together.map((mp3) => readMp3Stream(mp3)?.channels),
  };
}
