/*
 * The Argon2 computation, in WebAssembly. Imported by name at the top so the
 * bundle keeps only Argon2; only the worker (and the tests) load this module.
 */
import { argon2d, argon2i, argon2id } from 'hash-wasm';
import { ToolError } from '@/lib/errors';
import {
  checkParams,
  constantTimeEqual,
  encodeHash,
  parseEncoded,
  type Argon2Params,
  type Argon2Result,
  type Variant,
} from './logic';
import { s } from './strings';

const FUNCTIONS: Record<Variant, typeof argon2id> = { argon2id, argon2i, argon2d };

/** The raw Argon2 tag for a password. Parameters are checked first. */
export async function computeArgon2(password: string, params: Argon2Params): Promise<Uint8Array> {
  checkParams(params);
  // The library refuses an empty password; say so in words.
  if (!password) throw new ToolError(s.enterAPassword);
  return FUNCTIONS[params.variant]({
    password,
    salt: params.salt,
    iterations: params.iterations,
    parallelism: params.parallelism,
    memorySize: params.memory,
    hashLength: params.hashLength,
    outputType: 'binary',
  });
}

export async function hashPassword(password: string, params: Argon2Params): Promise<Argon2Result> {
  const hash = await computeArgon2(password, params);
  return { ...params, hash, encoded: encodeHash(params, hash) };
}

/**
 * True when the password produces the encoded hash. The encoded form is read
 * strictly first, then the tag is recomputed with its own parameters and length
 * and compared in constant time: a truncated or altered hash cannot match.
 */
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parsed = parseEncoded(encoded);
  const computed = await computeArgon2(password, parsed);
  return constantTimeEqual(computed, parsed.hash);
}
