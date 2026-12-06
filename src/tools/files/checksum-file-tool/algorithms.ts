/**
 * The checksum algorithms the tool writes and reads, and what identifies each
 * in a list: the length of its hexadecimal digest, the tag the BSD-style line
 * format puts in front of the name, and the name a list of them usually has.
 * The hex lengths are all different, so an untagged line says by its length
 * alone which algorithm made it.
 */
export const ALGORITHMS = {
  md5: { label: 'MD5', hexLength: 32, tag: 'MD5', listName: 'MD5SUMS' },
  sha1: { label: 'SHA-1', hexLength: 40, tag: 'SHA1', listName: 'SHA1SUMS' },
  sha256: { label: 'SHA-256', hexLength: 64, tag: 'SHA256', listName: 'SHA256SUMS' },
  sha384: { label: 'SHA-384', hexLength: 96, tag: 'SHA384', listName: 'SHA384SUMS' },
  sha512: { label: 'SHA-512', hexLength: 128, tag: 'SHA512', listName: 'SHA512SUMS' },
} as const;

export type AlgorithmId = keyof typeof ALGORITHMS;

export const ALGORITHM_IDS = Object.keys(ALGORITHMS) as AlgorithmId[];

/** The algorithm whose hex digest has this many characters, if any. */
export function algorithmForLength(length: number): AlgorithmId | null {
  return ALGORITHM_IDS.find((id) => ALGORITHMS[id].hexLength === length) ?? null;
}

/**
 * The algorithm a BSD-style tag names. Accepts what the common programs write:
 * `SHA256` (cksum, shasum, BSD), `SHA2-256` (OpenSSL 3), and either case.
 */
export function algorithmForTag(tag: string): AlgorithmId | null {
  const normal = tag
    .toUpperCase()
    .replace(/^SHA2-/, 'SHA')
    .replace(/-/g, '');
  return ALGORITHM_IDS.find((id) => ALGORITHMS[id].tag === normal) ?? null;
}
