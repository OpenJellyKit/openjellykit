/**
 * Which engine families a piece of code depends on, read from its imports.
 *
 * Shared by `pnpm test:tool` (which runs the tests of the engines a tool uses)
 * and `pnpm e2e:affected` (which tests the tools an engine change can reach),
 * so both follow an import the same way.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** `@/engines/<family>`, written as a static or dynamic import, with or without a subpath. */
const ENGINE_IMPORT = /['"]@\/engines\/([a-z0-9-]+)(?:\/[^'"]*)?['"]/g;
const SOURCE = /\.(ts|tsx|mts|mjs|js)$/;

/** Engine families named by imports in one source text. */
export function enginesNamedIn(source) {
  return [...new Set([...source.matchAll(ENGINE_IMPORT)].map((match) => match[1]))];
}

/** Engine families imported by the source files in `folder`, its subfolders included. */
export function enginesImportedBy(folder) {
  if (!existsSync(folder)) return [];
  const families = new Set();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !SOURCE.test(entry.name)) continue;
    const source = readFileSync(path.join(entry.parentPath, entry.name), 'utf8');
    for (const family of enginesNamedIn(source)) families.add(family);
  }
  return [...families];
}

/**
 * Every family reachable from `direct`, `direct` included, sorted. `importsOf`
 * gives the families one family's own code imports.
 */
export function engineClosure(direct, importsOf) {
  const found = new Set();
  const queue = [...direct];
  while (queue.length > 0) {
    const family = queue.pop();
    if (!family || found.has(family)) continue;
    found.add(family);
    queue.push(...importsOf(family));
  }
  return [...found].sort();
}
