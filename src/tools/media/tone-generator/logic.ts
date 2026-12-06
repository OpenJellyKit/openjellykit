import { noteOf } from '@/engines/audio-analysis';
import { dbToGain } from '@/engines/audio-buffer';
import {
  checkSpec,
  framesOf,
  type ChannelSpec,
  type SynthSpec,
  type ToneSpec,
} from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const SPEED_OF_SOUND = 343;

const WAVEFORM_LABEL: Record<Options['waveform'], string> = {
  sine: s.sine,
  square: s.square,
  sawtooth: s.sawtooth,
  triangle: s.triangle,
};

const BYTES_PER_SAMPLE: Record<Options['bitDepth'], number> = { '16': 2, '24': 3, '32f': 4 };

const hz = (value: number) => formatNumber(value, 2);

/** Puts the tones in the channel the person chose: one channel for both ears. */
function place(tones: ToneSpec[], output: Options['output']): ChannelSpec[] {
  if (output === 'left') return [{ tones }, { tones: [] }];
  if (output === 'right') return [{ tones: [] }, { tones }];
  return [{ tones }];
}

/**
 * The sound the options describe. `sampleRate` overrides the chosen rate,
 * for playing at the device's own rate. Throws a ToolError for a sound that
 * cannot be made, such as a frequency above what the sample rate can hold.
 */
export function toneSpec(options: Options, sampleRate = Number(options.sampleRate)): SynthSpec {
  const peak = dbToGain(Math.min(0, options.volume));
  const seconds = options.duration;
  let channels: ChannelSpec[];
  if (options.mode === 'binaural') {
    if (!(options.beat < options.carrier)) throw new ToolError(s.beatTooWide);
    const noiseShare = options.noise === 'none' ? 0 : dbToGain(options.noiseLevel);
    const toneGain = peak / (1 + noiseShare);
    const noise =
      options.noise === 'none' ? undefined : { color: options.noise, gain: peak - toneGain };
    const ear = (frequency: number): ChannelSpec => ({
      tones: [{ waveform: 'sine', frequency, gain: toneGain }],
      ...(noise ? { noise } : {}),
    });
    channels = [ear(options.carrier - options.beat / 2), ear(options.carrier + options.beat / 2)];
  } else if (options.mode === 'sweep') {
    channels = place(
      [
        {
          waveform: options.waveform,
          frequency: options.startFrequency,
          endFrequency: options.endFrequency,
          curve: options.curve,
          gain: peak,
        },
      ],
      options.output,
    );
  } else {
    channels = place(
      [{ waveform: options.waveform, frequency: options.frequency, gain: peak }],
      options.output,
    );
  }
  const spec: SynthSpec = { sampleRate, seconds, channels };
  checkSpec(spec);
  return spec;
}

/** "tone-440hz-sine.wav", "sweep-20-20000hz-log.wav", "binaural-10hz-200hz.wav". */
export function wavName(options: Options): string {
  const tidy = (value: number) => String(Math.round(value * 100) / 100).replace('.', '_');
  if (options.mode === 'binaural') {
    return code`binaural-${tidy(options.beat)}hz-on-${tidy(options.carrier)}hz.wav`;
  }
  if (options.mode === 'sweep') {
    return code`sweep-${tidy(options.startFrequency)}-${tidy(options.endFrequency)}hz-${options.curve}.wav`;
  }
  return code`tone-${tidy(options.frequency)}hz-${options.waveform}.wav`;
}

function noteText(frequency: number): string {
  const note = noteOf(frequency);
  return note ? s.noteName(note.name, note.octave, note.cents) : '–';
}

function wavelengthText(frequency: number): string {
  const metres = SPEED_OF_SOUND / frequency;
  return metres >= 1
    ? s.metres(formatNumber(metres, 2))
    : s.centimetres(formatNumber(metres * 100, 1));
}

/** The facts about the sound: what it is, the note it is nearest, how big the WAV will be. */
export function toneReadout(options: Options): Readout {
  const spec = toneSpec(options);
  const bytes = 44 + framesOf(spec) * spec.channels.length * BYTES_PER_SAMPLE[options.bitDepth];
  const seconds = formatNumber(options.duration, 2);
  const level = {
    label: s.level,
    value: s.decibelsFs(formatNumber(Math.min(0, options.volume), 1)),
  };
  const size = { label: s.fileSize, value: formatBytes(bytes) };
  const waveform = WAVEFORM_LABEL[options.waveform];

  if (options.mode === 'binaural') {
    return {
      summary: {
        tone: 'ok',
        text: s.summary(s.binauralSummary(hz(options.beat), hz(options.carrier)), seconds),
      },
      sections: [
        {
          kind: 'stats',
          stats: [
            { label: s.beatStat, value: s.hertz(hz(options.beat)) },
            { label: s.leftEar, value: s.hertz(hz(options.carrier - options.beat / 2)) },
            { label: s.rightEar, value: s.hertz(hz(options.carrier + options.beat / 2)) },
          ],
        },
        { kind: 'rows', rows: [level, size] },
        { kind: 'note', tone: 'info', text: s.headphones },
      ],
    };
  }

  if (options.mode === 'sweep') {
    const from = options.startFrequency;
    const to = options.endFrequency;
    const rate =
      options.curve === 'log'
        ? s.octavesPerSecond(formatNumber(Math.abs(Math.log2(to / from)) / options.duration, 3))
        : s.hertzPerSecond(formatNumber(Math.abs(to - from) / options.duration, 1));
    return {
      summary: { tone: 'ok', text: s.summary(s.sweepSummary(waveform, hz(from), hz(to)), seconds) },
      sections: [
        {
          kind: 'stats',
          stats: [
            { label: s.sweepRange, value: s.range(hz(from), hz(to)) },
            { label: s.sweepRate, value: rate },
          ],
        },
        { kind: 'rows', rows: [level, size] },
      ],
    };
  }

  const frequency = options.frequency;
  return {
    summary: { tone: 'ok', text: s.summary(s.steadySummary(waveform, hz(frequency)), seconds) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.frequencyStat, value: s.hertz(hz(frequency)) },
          { label: s.nearestNote, value: noteText(frequency) },
          { label: s.period, value: s.milliseconds(formatNumber(1000 / frequency, 3)) },
        ],
      },
      {
        kind: 'rows',
        rows: [
          { label: s.wavelength, value: wavelengthText(frequency), hint: s.wavelengthHint },
          level,
          size,
        ],
      },
    ],
  };
}
