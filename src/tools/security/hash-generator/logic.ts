import { md5, sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { ALGORITHM_META, type AlgorithmId, type Digests } from './readout';

export {
  ALGORITHM_META,
  createRunCache,
  encodeDigest,
  findMatch,
  hashReadout,
  pastedHashes,
  toBase64,
  toHex,
  type AlgorithmId,
  type Digests,
  type HashOptions,
  type RunContext,
} from './readout';

type Hasher = { update(data: Uint8Array): unknown; digest(): Uint8Array };

const CREATORS: Record<AlgorithmId, () => Hasher> = {
  md5: () => md5.create(),
  sha1: () => sha1.create(),
  sha256: () => sha256.create(),
  sha384: () => sha384.create(),
  sha512: () => sha512.create(),
  'sha3-256': () => sha3_256.create(),
};

export const ALGORITHMS = ALGORITHM_META.map((algorithm) => ({
  ...algorithm,
  create: CREATORS[algorithm.id],
}));

/** Feeds chunks through every algorithm in one pass. Call `add`, then `finish`. */
export function createMultiHasher() {
  const hashers = ALGORITHMS.map((algorithm) => ({ id: algorithm.id, hasher: algorithm.create() }));
  return {
    add(chunk: Uint8Array) {
      for (const { hasher } of hashers) hasher.update(chunk);
    },
    finish(): Digests {
      const digests = {} as Digests;
      for (const { id, hasher } of hashers) digests[id] = hasher.digest();
      return digests;
    },
  };
}

export function hashBytes(bytes: Uint8Array): Digests {
  const hasher = createMultiHasher();
  hasher.add(bytes);
  return hasher.finish();
}

export function hashText(text: string): Digests {
  return hashBytes(new TextEncoder().encode(text));
}
