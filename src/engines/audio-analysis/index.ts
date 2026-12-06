/**
 * Audio-analysis engine: waveform summaries, spectra and pitch naming for
 * decoded audio (`Float32Array` channels). Pure and synchronous: run it in a
 * worker for long files. See README.md.
 */
export { MAX_BUCKETS, reducePeaks, waveformPeaks, type PeakSource, type Peaks } from './peaks';
export {
  FLOOR_DB,
  MAX_COLUMNS,
  MAX_WINDOW,
  MIN_WINDOW,
  averageSpectrum,
  dominantFrequency,
  fft,
  isPowerOfTwo,
  noteOf,
  spectrogram,
  windowCoefficients,
  type Note,
  type Spectrogram,
  type WindowKind,
} from './spectrum';
export {
  PITCH_DEFAULTS,
  detectPitch,
  pitchFrameSize,
  type Pitch,
  type PitchOptions,
} from './pitch';
