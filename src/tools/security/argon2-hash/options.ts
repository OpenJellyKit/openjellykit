import { field, type Fields, type FieldValues } from '@/lib/fields';
import {
  MAX_HASH_LENGTH,
  MAX_ITERATIONS,
  MAX_MEMORY_KIB,
  MAX_PARALLELISM,
  MIN_HASH_LENGTH,
} from './limits';
import { s } from './strings';

const hashing = (values: Readonly<Record<string, unknown>>) => values.mode === 'hash';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { hash: s.hashMode, verify: s.verifyMode }, 'hash'),
  variant: field.segmented(
    s.variant,
    { argon2id: s.argon2id, argon2i: s.argon2i, argon2d: s.argon2d },
    'argon2id',
    { help: s.variantHelp, when: hashing },
  ),
  memory: field.number(s.memory, 65536, {
    min: 8,
    max: MAX_MEMORY_KIB,
    step: 1024,
    unit: s.memoryUnit,
    help: s.memoryHelp('262144 KiB (256 MiB)'),
    when: hashing,
  }),
  iterations: field.number(s.iterations, 3, {
    min: 1,
    max: MAX_ITERATIONS,
    step: 1,
    help: s.iterationsHelp(MAX_ITERATIONS),
    when: hashing,
  }),
  parallelism: field.number(s.parallelism, 4, {
    min: 1,
    max: MAX_PARALLELISM,
    step: 1,
    help: s.parallelismHelp,
    when: hashing,
  }),
  hashLength: field.number(s.hashLength, 32, {
    min: MIN_HASH_LENGTH,
    max: MAX_HASH_LENGTH,
    step: 1,
    unit: s.bytesUnit,
    when: hashing,
  }),
  salt: field.segmented(
    s.salt,
    { random: s.saltRandom, text: s.saltText, hex: s.saltHex },
    'random',
    { when: hashing },
  ),
  saltValue: field.text(s.saltValue, '', {
    mono: true,
    maxLength: 1024,
    placeholder: s.saltPlaceholder,
    when: (values) => values.mode === 'hash' && values.salt !== 'random',
  }),
  encoded: field.text(s.encodedToCheck, '', {
    mono: true,
    maxLength: 2048,
    placeholder: s.encodedPlaceholder,
    when: (values) => values.mode === 'verify',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
