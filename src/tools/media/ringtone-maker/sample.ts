import type { AudioData } from '@/engines/audio-buffer';

/*
 * The sample track: a 45-second chime tune made from plain maths, so there is
 * something to trim without a file and nothing to download. Four turns of a
 * C - A minor - F - G progression, each fuller than the last, then one held
 * chord. Every note is a struck bell: a few sine partials that die away.
 */

export const SAMPLE_RATE = 44_100;
export const SAMPLE_SECONDS = 45;
/** The loudest sample of the tune, as a share of full scale. */
export const SAMPLE_PEAK = 0.7;

/** Seconds per beat: 100 beats a minute. */
const BEAT = 0.6;
/** Each chord lasts four beats; the four chords together are one turn. */
const CHORDS = [
  [48, 55, 60, 64, 67, 72],
  [45, 52, 57, 60, 64, 69],
  [41, 48, 53, 57, 60, 65],
  [43, 50, 55, 59, 62, 67],
] as const;
const TURNS = 4;
/** A bell's partials: a multiple of its pitch, a share of its level, seconds to die to about a third. */
const PARTIALS = [
  [1, 1, 0.55],
  [2, 0.32, 0.3],
  [3, 0.11, 0.18],
] as const;
/** A partial is dropped once it has fallen this far. */
const QUIET = 0.0005;

type Note = { at: number; midi: number; level: number; pan: number };

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The notes of the tune, with the time each is struck. */
export function sampleNotes(): Note[] {
  const notes: Note[] = [];
  for (let turn = 0; turn < TURNS; turn += 1) {
    CHORDS.forEach((chord, index) => {
      const start = (turn * CHORDS.length + index) * 4 * BEAT;
      const [bass, fifth, root, third, top, high] = chord;
      // The first turn is spare: the chord, one note to a beat.
      if (turn === 0) {
        [root, third, top, third].forEach((midi, beat) =>
          notes.push({ at: start + beat * BEAT, midi, level: 0.5, pan: beat % 2 ? 0.3 : -0.3 }),
        );
        return;
      }
      // After that the chord runs in half beats, left and right in turn.
      [root, top, third, high, top, third, high, top].forEach((midi, step) =>
        notes.push({
          at: start + (step * BEAT) / 2,
          midi,
          level: turn === 1 ? 0.5 : 0.56,
          pan: step % 2 ? 0.45 : -0.45,
        }),
      );
      // The third turn gains a bass note under each chord, the fourth a fifth as well.
      if (turn >= 2) notes.push({ at: start, midi: bass, level: 0.8, pan: 0 });
      if (turn >= 3) notes.push({ at: start + 2 * BEAT, midi: fifth, level: 0.62, pan: 0 });
    });
  }
  // The last chord, struck together and left to ring.
  const end = TURNS * CHORDS.length * 4 * BEAT;
  [36, 48, 55, 60, 64, 72].forEach((midi, index) =>
    notes.push({ at: end + index * 0.045, midi, level: 0.7, pan: (index - 2.5) / 6 }),
  );
  return notes;
}

/**
 * Adds one dying sine to both channels. It is worked out as a resonator, each
 * sample from the two before it, which costs two multiplications a sample
 * and starts from exactly zero, so no note begins with a click.
 */
function strike(
  left: Float32Array,
  right: Float32Array,
  from: number,
  frequency: number,
  level: number,
  fall: number,
  pan: number,
) {
  const angle = (2 * Math.PI * frequency) / SAMPLE_RATE;
  const keep = Math.exp(-1 / (fall * SAMPLE_RATE));
  const turn = 2 * keep * Math.cos(angle);
  const shrink = keep * keep;
  const frames = Math.min(left.length - from, Math.ceil(Math.log(QUIET) / Math.log(keep)));
  // An even-power pan: the two sides always add to the same loudness.
  const side = ((pan + 1) * Math.PI) / 4;
  const toLeft = Math.cos(side) * level;
  const toRight = Math.sin(side) * level;
  let before = 0;
  let last = keep * Math.sin(angle);
  for (let frame = 1; frame < frames; frame += 1) {
    const index = from + frame;
    left[index] = (left[index] ?? 0) + last * toLeft;
    right[index] = (right[index] ?? 0) + last * toRight;
    const next = turn * last - shrink * before;
    before = last;
    last = next;
  }
}

/** The whole tune as stereo samples, scaled so that its loudest moment is at `SAMPLE_PEAK`. */
export function makeSample(): AudioData {
  const frames = SAMPLE_RATE * SAMPLE_SECONDS;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (const note of sampleNotes()) {
    const from = Math.round(note.at * SAMPLE_RATE);
    if (from >= frames) continue;
    for (const [multiple, share, fall] of PARTIALS) {
      // Low notes ring longer than high ones, as a struck bar does.
      const ring = fall * (note.midi < 50 ? 2.4 : note.midi < 58 ? 1.5 : 1);
      strike(left, right, from, hertz(note.midi) * multiple, note.level * share, ring, note.pan);
    }
  }
  let top = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    top = Math.max(top, Math.abs(left[frame] ?? 0), Math.abs(right[frame] ?? 0));
  }
  const scale = top > 0 ? SAMPLE_PEAK / top : 1;
  // The last half second is drawn down to nothing, so the tune ends in silence, not mid-ring.
  const tail = SAMPLE_RATE / 2;
  for (let frame = 0; frame < frames; frame += 1) {
    const out = frame >= frames - tail ? (frames - 1 - frame) / tail : 1;
    left[frame] = (left[frame] ?? 0) * scale * out;
    right[frame] = (right[frame] ?? 0) * scale * out;
  }
  return { sampleRate: SAMPLE_RATE, channels: [left, right] };
}
