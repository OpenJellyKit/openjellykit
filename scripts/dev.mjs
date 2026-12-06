#!/usr/bin/env node
/**
 * `pnpm dev`: prepares generated files, then runs the registry generator in
 * watch mode next to `next dev`, so a tool folder created while the server is
 * running shows up without a restart.
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const script = (name) => path.join(ROOT, 'scripts', name);

// The licence gate runs here too: the /licenses/ page is built from its output.
for (const [name, ...flags] of [['generate-licenses.mjs', '--quiet'], ['copy-vendor.mjs']]) {
  const result = spawnSync(node, [script(name), ...flags], { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const children = [
  spawn(node, [script('generate-registry.mjs'), '--watch'], { cwd: ROOT, stdio: 'inherit' }),
  spawn(
    node,
    [
      path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'),
      'dev',
      ...process.argv.slice(2),
    ],
    { cwd: ROOT, stdio: 'inherit' },
  ),
];

let closing = false;
function shutdown(code) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill('SIGTERM');
  process.exit(code);
}

for (const child of children) child.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
