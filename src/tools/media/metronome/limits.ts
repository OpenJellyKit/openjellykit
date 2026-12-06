export const MIN_BPM = 30;
export const MAX_BPM = 260;
export const MAX_BARS = 999;
/** Ten minutes of 48 kHz mono 16-bit is about 58 MB. */
export const MAX_TRACK_SECONDS = 600;

/** Keys are `<beats>-<note value>`; the labels are the signatures as musicians write them. */
export const SIGNATURES = {
  '1-4': '1/4',
  '2-4': '2/4',
  '3-4': '3/4',
  '4-4': '4/4',
  '5-4': '5/4',
  '6-4': '6/4',
  '7-4': '7/4',
  '3-8': '3/8',
  '5-8': '5/8',
  '6-8': '6/8',
  '7-8': '7/8',
  '9-8': '9/8',
  '12-8': '12/8',
} as const;

export type SignatureKey = keyof typeof SIGNATURES;
