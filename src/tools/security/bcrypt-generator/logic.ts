import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { byteLength } from '@/lib/text';
import { s } from './strings';

export const MIN_COST = 4;
export const MAX_COST = 15;
/** Checking costs as much as hashing; past this a check takes minutes in a browser. */
export const MAX_VERIFY_COST = 16;
/** Bcrypt reads at most this many bytes of the password. */
export const MAX_PASSWORD_BYTES = 72;

export type ParsedHash = {
  hash: string;
  version: string;
  cost: number;
  salt: string;
  digest: string;
};

const HASH_PATTERN = /^\$(2[a-z]?)\$(\d{2})\$([./A-Za-z0-9]{22})([./A-Za-z0-9]{31})$/;
const SUPPORTED_VERSIONS = new Set(['2a', '2b', '2y']);

/** Splits a modular-crypt bcrypt hash into its parts, refusing what cannot be checked. */
export function parseHash(text: string): ParsedHash {
  const hash = text.trim();
  if (!hash) throw new ToolError(s.enterAHash);
  const match = HASH_PATTERN.exec(hash);
  if (!match) throw new ToolError(s.notABcryptHash);
  const [, version = '', costText = '', salt = '', digest = ''] = match;
  if (!SUPPORTED_VERSIONS.has(version)) throw new ToolError(s.unsupportedVersion(version));
  const cost = Number(costText);
  if (cost < MIN_COST || cost > 31) throw new ToolError(s.costOutOfRange(cost));
  if (cost > MAX_VERIFY_COST) throw new ToolError(s.costTooHigh(cost, MAX_VERIFY_COST));
  return { hash, version, cost, salt, digest };
}

const loadBcrypt = async () => (await import('bcryptjs')).default;

/**
 * Hashes a password. `salt` is for tests with published vectors; without it a
 * fresh random salt comes from the browser's secure random source.
 */
export async function hashPassword(password: string, cost: number, salt?: string): Promise<string> {
  if (!Number.isInteger(cost) || cost < MIN_COST || cost > MAX_COST) {
    throw new ToolError(s.chooseACost(MIN_COST, MAX_COST));
  }
  const bcrypt = await loadBcrypt();
  return bcrypt.hashSync(password, salt ?? bcrypt.genSaltSync(cost));
}

/** True when the password produces the given hash. The hash is validated first. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const parsed = parseHash(hash);
  const bcrypt = await loadBcrypt();
  return bcrypt.compareSync(password, parsed.hash);
}

function detailRows(parsed: ParsedHash): ReadoutSection {
  return {
    kind: 'rows',
    rows: [
      { label: s.version, value: `$${parsed.version}$`, mono: true },
      {
        label: s.cost,
        value: String(parsed.cost),
        hint: s.rounds(formatNumber(2 ** parsed.cost, 0)),
      },
      { label: s.salt, value: parsed.salt, mono: true, copy: true },
      { label: s.digest, value: parsed.digest, mono: true },
    ],
  };
}

function lengthNote(password: string): ReadoutSection[] {
  const bytes = byteLength(password);
  return bytes > MAX_PASSWORD_BYTES
    ? [{ kind: 'note', tone: 'warn', text: s.truncated(bytes) }]
    : [];
}

export function hashReadout(password: string, hash: string): Readout {
  const parsed = parseHash(hash);
  return {
    summary: { tone: 'ok', text: s.hashedAtCost(parsed.cost) },
    sections: [
      { kind: 'rows', rows: [{ label: s.hash, value: hash, mono: true, copy: true }] },
      detailRows(parsed),
      ...lengthNote(password),
      { kind: 'note', tone: 'info', text: s.freshSalt },
    ],
  };
}

export function verifyReadout(password: string, hash: string, matches: boolean): Readout {
  return {
    summary: matches ? { tone: 'ok', text: s.matches } : { tone: 'danger', text: s.doesNotMatch },
    sections: [detailRows(parseHash(hash)), ...lengthNote(password)],
  };
}
