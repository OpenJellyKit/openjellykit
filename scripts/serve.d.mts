import type { Server } from 'node:http';

/** Types for serve.mjs, so the end-to-end tests can start a server of their own. */
export function createStaticServer(options?: {
  /** Directory to serve, relative to the repository root. Defaults to `out`. */
  dir?: string;
  /** Return replacement bytes for a file, or undefined to serve it unchanged. */
  rewrite?: (pathname: string, read: () => Buffer) => string | Uint8Array | undefined;
}): Server;
