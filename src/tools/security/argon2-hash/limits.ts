/*
 * What this page will compute. Argon2 holds all of its memory at once in a
 * WebAssembly heap; 256 MiB is what a current phone's browser tab can be
 * relied on to allocate, and 20 passes over that already take tens of seconds.
 */
export const MAX_MEMORY_KIB = 256 * 1024;
export const MAX_ITERATIONS = 20;
export const MAX_PARALLELISM = 16;
export const MIN_HASH_LENGTH = 4;
export const MAX_HASH_LENGTH = 128;
export const MIN_SALT_BYTES = 8;
export const MAX_SALT_BYTES = 512;
export const RANDOM_SALT_BYTES = 16;
