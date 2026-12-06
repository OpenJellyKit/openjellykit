import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The dependency checks in e2e/dependencies/ that need no DOM, run in Node the
 * way a tool's logic test would import the library. The browser half of each
 * check is e2e/dependencies.spec.ts.
 */

const DIR = path.resolve(import.meta.dirname, '..', 'e2e', 'dependencies');
const names = readdirSync(DIR)
  .filter((file) => file.endsWith('.check.ts'))
  .map((file) => file.slice(0, -'.check.ts'.length))
  .sort();

describe('dependency checks in Node', () => {
  it('finds the checks', () => {
    expect(names.length).toBeGreaterThan(0);
  });

  for (const name of names) {
    it(name, async () => {
      const check = await import(path.join(DIR, `${name}.check.ts`));
      expect(check.runsIn, name).toContain('browser');
      if (!check.runsIn.includes('node')) return;
      expect(await check.default()).toEqual(check.expected);
    });
  }
});
