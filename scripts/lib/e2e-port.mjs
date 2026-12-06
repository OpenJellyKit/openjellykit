/**
 * The port the end-to-end suite serves this checkout's out/ on.
 *
 * When running multiple worktrees or checkouts on one machine, a fixed port
 * would let the first server answer another checkout's tests. Deriving the port
 * from the checkout path keeps it stable per checkout and distinct across
 * checkouts. Set E2E_PORT to choose it yourself.
 *
 * The Playwright configuration is evaluated once per worker process, so the
 * answer has to be a pure function of the checkout, never "any free port".
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Derived ports fall in this range: above the well-known ones, below the ephemeral ones. */
export const PORT_RANGE = { first: 20000, count: 20000 };

export function e2ePort(root = ROOT, env = process.env) {
  const chosen = env.E2E_PORT;
  if (chosen !== undefined && chosen !== '') {
    const port = Number(chosen);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error(`E2E_PORT must be a whole number from 1024 to 65535 (it is "${chosen}").`);
    }
    return port;
  }
  const digest = createHash('sha256').update(path.resolve(root)).digest();
  return PORT_RANGE.first + (digest.readUInt32BE(0) % PORT_RANGE.count);
}

export function e2eBaseUrl(root = ROOT, env = process.env) {
  return `http://localhost:${e2ePort(root, env)}`;
}
