/**
 * Audio-filters engine: second-order (biquad) filters for decoded audio held
 * as `Float32Array` channels. Peaks, shelves, high and low passes; pure and
 * synchronous, so run it in a worker for long files. See README.md.
 */
export {
  BUTTERWORTH_4_Q,
  DEFAULT_Q,
  MAX_FREQUENCY,
  MAX_GAIN_DB,
  MAX_Q,
  MIN_FREQUENCY,
  MIN_Q,
  checkBand,
  designBands,
  designBiquad,
  filterChannel,
  filterChannels,
  magnitudeDb,
  type Biquad,
  type FilterBand,
  type FilterKind,
} from './biquad';
