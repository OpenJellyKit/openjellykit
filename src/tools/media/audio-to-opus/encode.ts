/**
 * The encoding itself: the browser's Opus encoder (WebCodecs) fed planar samples, its packets
 * written to Ogg by `./ogg` or to WebM through the video-transcode engine's muxer. Runs in the
 * tool's worker.
 */
import { frameCount, resample, type AudioData as Pcm } from '@/engines/audio-buffer';
import { createSink } from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  checkEncodeBudget,
  encodeRate,
  FLUSH_SECONDS,
  mixChannels,
  OPUS_RATE,
  samplesAt48,
  type EncodeSettings,
} from './logic';
import { opusHead, packetSamples, preSkipOf, writeOggOpus } from './ogg';
import { s } from './strings';
import { opusRates } from './support';

export type Stage = 'resampling' | 'encoding' | 'writing';
export type Report = (stage: Stage, fraction: number | null) => void;

/**
 * libopus's look-ahead at 48 kHz for its usual modes: the pre-skip to declare when an encoder
 * does not say what its own is.
 */
const DEFAULT_PRE_SKIP = 312;
/** Samples handed to the encoder at a time: a fifth of a second. */
const STEP_SECONDS = 0.2;
/** Chunks the encoder may hold before more are given, so the samples are not all copied at once. */
const MAX_QUEUE = 4;

function waitForQueue(encoder: AudioEncoder): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      encoder.removeEventListener('dequeue', done);
      resolve();
    };
    const timer = setTimeout(done, 10);
    encoder.addEventListener('dequeue', done);
  });
}

function concat(pieces: readonly Uint8Array[]): Uint8Array {
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

type Encoded = { packets: Uint8Array[]; preSkip: number };

async function runEncoder(
  audio: Pcm,
  bitrate: number,
  padFrames: number,
  report: Report,
): Promise<Encoded> {
  const packets: Uint8Array[] = [];
  let description: Uint8Array | null = null;
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push(data);
      const given = meta?.decoderConfig?.description;
      if (given && !description) {
        description = ArrayBuffer.isView(given)
          ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice()
          : new Uint8Array(given).slice();
      }
    },
    error: (error) => {
      failure ??= error;
    },
  });
  const channels = audio.channels.length;
  const rate = audio.sampleRate;
  try {
    encoder.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: channels, bitrate });
    const frames = frameCount(audio);
    const total = frames + padFrames;
    const step = Math.round(rate * STEP_SECONDS);
    let reported = -1;
    const isClosed = () => encoder.state === 'closed';
    for (let at = 0; at < total; at += step) {
      if (failure || isClosed()) break;
      while (!failure && !isClosed() && encoder.encodeQueueSize > MAX_QUEUE) {
        await waitForQueue(encoder);
      }
      if (failure || isClosed()) break;
      const length = Math.min(step, total - at);
      const planar = new Float32Array(length * channels);
      const real = Math.max(0, Math.min(length, frames - at));
      audio.channels.forEach((channel, index) => {
        planar.set(channel.subarray(at, at + real), index * length);
      });
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate: rate,
        numberOfFrames: length,
        numberOfChannels: channels,
        timestamp: Math.round((at / rate) * 1e6),
        data: planar,
      });
      try {
        encoder.encode(data);
      } finally {
        data.close();
      }
      const percent = Math.floor(((at + length) / total) * 100);
      if (percent !== reported) {
        reported = percent;
        report('encoding', percent / 100);
      }
    }
    if (!failure) await encoder.flush();
  } catch (error) {
    failure ??= error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failure) throw new ToolError(s.encoderFailed, { cause: failure });
  return { packets, preSkip: preSkipOf(description) ?? DEFAULT_PRE_SKIP };
}

export type EncodeResult = {
  bytes: Uint8Array;
  /** The rate the samples were encoded at, and the one they arrived at. */
  encodedRate: number;
  sourceRate: number;
  channels: number;
  preSkip: number;
};

const vendor = code`WebCodecs AudioEncoder`;

/** Encodes decoded audio to Opus in the chosen container. */
export async function encodeOpus(
  source: Pcm,
  settings: EncodeSettings,
  report: Report,
): Promise<EncodeResult> {
  const mixed = mixChannels(source, settings.channels);
  const count = mixed.channels.length;
  const rates = await opusRates(count);
  if (!rates.includes(OPUS_RATE)) throw new ToolError(s.noEncoder, { detail: s.noEncoderDetail });
  const rate = encodeRate(mixed.sampleRate, rates);
  checkEncodeBudget(frameCount(mixed), mixed.sampleRate, rate, count);
  let audio = mixed;
  if (rate !== mixed.sampleRate) {
    report('resampling', null);
    audio = resample(mixed, rate);
  }
  const frames = frameCount(audio);
  const ogg = settings.container === 'ogg';
  // Only Ogg can say where the audio ends, so only there is it worth flushing the encoder.
  const pad = ogg ? Math.round(rate * FLUSH_SECONDS) : 0;
  const { packets, preSkip } = await runEncoder(audio, settings.bitrate, pad, report);
  report('writing', null);

  let pieces: Uint8Array[];
  if (ogg) {
    pieces = writeOggOpus({
      packets,
      channels: count,
      preSkip,
      inputRate: source.sampleRate,
      samples: samplesAt48(frames, rate),
      serial: settings.serial,
      vendor,
    });
  } else {
    const sink = await createSink('webm', null, {
      codec: 'opus',
      sampleRate: OPUS_RATE,
      channels: count,
    });
    const head = opusHead(count, preSkip, source.sampleRate);
    let position = 0;
    packets.forEach((packet, index) => {
      const duration = packetSamples(packet) / OPUS_RATE;
      sink.addAudio(
        packet,
        position,
        duration,
        index === 0
          ? { codec: 'opus', sampleRate: OPUS_RATE, numberOfChannels: count, description: head }
          : undefined,
      );
      position += duration;
    });
    pieces = sink.finish();
  }
  return {
    bytes: concat(pieces),
    encodedRate: rate,
    sourceRate: source.sampleRate,
    channels: count,
    preSkip,
  };
}
