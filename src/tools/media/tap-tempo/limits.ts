/** Fewest and most taps the tempo may be averaged over. */
export const MIN_AVERAGED = 2;
export const MAX_AVERAGED = 32;
/** Shortest and longest pause, in seconds, after which counting starts again. */
export const MIN_RESET_SECONDS = 1;
export const MAX_RESET_SECONDS = 10;
/**
 * Two taps closer than this (1,500 beats a minute) are one tap registered
 * twice, by a bouncing switch or a pointer and a key together, not a beat.
 */
export const MIN_GAP_MS = 40;
