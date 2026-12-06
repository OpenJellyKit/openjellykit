export type UuidVersion = 'v4' | 'v7';
export type UuidOptions = {
  version: UuidVersion;
  uppercase: boolean;
  hyphens: boolean;
  braces: boolean;
};

/** Fills and returns a buffer of cryptographically strong random bytes. */
export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

function hyphenate(hex: string): string {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** RFC 9562 version 4: random, with version and variant bits set. `random` is 16 bytes. */
export function uuidV4(random: Uint8Array = randomBytes(16)): string {
  const bytes = random.slice(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return hyphenate(toHex(bytes));
}

/**
 * RFC 9562 version 7: 48-bit Unix time in milliseconds, then random bits.
 * `random` supplies bytes 6 to 15 (10 bytes).
 */
export function uuidV7(
  timestampMs: number = Date.now(),
  random: Uint8Array = randomBytes(10),
): string {
  const bytes = new Uint8Array(16);
  const time = BigInt(Math.max(0, Math.floor(timestampMs)));
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Number((time >> BigInt(8 * (5 - index))) & 0xffn);
  }
  bytes.set(random.subarray(0, 10), 6);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return hyphenate(toHex(bytes));
}

/**
 * Returns a function that makes version 7 UUIDs in strictly increasing order.
 *
 * Random bits alone only order ids made in different milliseconds, and a bulk
 * batch is made within one or two. So the 12 bits after the timestamp hold a
 * counter (RFC 9562 section 6.2, fixed bit-length dedicated counter): it
 * starts at a random value when the clock moves on and goes up by one for
 * each further id in the same millisecond. The other 62 bits stay random.
 *
 * If the counter is used up, or the clock steps back, the timestamp runs
 * ahead of the clock rather than repeat or go backwards.
 */
export function createUuidV7Generator(
  now: () => number = () => Date.now(),
  random: (length: number) => Uint8Array = randomBytes,
): () => string {
  let lastMs = -1;
  let counter = 0;
  return () => {
    const bytes = random(10).slice(0, 10);
    const nowMs = Math.max(0, Math.floor(now()));
    // Eleven random bits: the top bit of the counter starts clear, which
    // leaves room for at least 2048 more ids in the millisecond.
    const seed = (((bytes[0] ?? 0) & 0x07) << 8) | (bytes[1] ?? 0);
    if (nowMs > lastMs) {
      lastMs = nowMs;
      counter = seed;
    } else if (counter < 0xfff) {
      counter += 1;
    } else {
      lastMs += 1;
      counter = seed;
    }
    bytes[0] = counter >> 8;
    bytes[1] = counter & 0xff;
    return uuidV7(lastMs, bytes);
  };
}

// One generator for the page, so that every id it hands out sorts after the one before.
const nextUuidV7 = createUuidV7Generator();

export function formatUuid(
  uuid: string,
  options: Pick<UuidOptions, 'uppercase' | 'hyphens' | 'braces'>,
): string {
  let out = options.hyphens ? uuid : uuid.replaceAll('-', '');
  if (options.uppercase) out = out.toUpperCase();
  return options.braces ? `{${out}}` : out;
}

export function generateUuid(options: UuidOptions): string {
  return formatUuid(options.version === 'v7' ? nextUuidV7() : uuidV4(), options);
}

/** The millisecond timestamp embedded in a version 7 UUID. */
export function timestampOfV7(uuid: string): number {
  return Number.parseInt(uuid.replaceAll('-', '').slice(0, 12), 16);
}
