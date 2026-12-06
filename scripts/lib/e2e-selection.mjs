/**
 * The selection file that narrows the browser suites to what a change can
 * affect (written by `pnpm e2e:affected`, read by playwright.config.ts and
 * e2e/support.ts).
 *
 * With E2E_SELECTION unset, or pointing at a selection that says `full`, every
 * suite runs exactly as it always has. A selection that cannot be read stops
 * the run: a suite that quietly tested nothing would be worse than one that
 * failed.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const SELECTION_ENV = 'E2E_SELECTION';

/**
 * The specs, besides the smoke test and the tools' own tests, that the other
 * engines (WebKit desktop and iPhone, Firefox) run in a full sweep. A narrowed
 * run keeps one of them in those engines only when it names an affected tool;
 * in Chromium they always run.
 */
export const CROSS_ENGINE_SPECS = [
  'e2e/chrome.spec.ts',
  'e2e/tools.spec.ts',
  'e2e/site-health.spec.ts',
  'e2e/search.spec.ts',
  'e2e/result-bar.spec.ts',
  'e2e/result-bar-2.spec.ts',
  'e2e/dependencies.spec.ts',
  'e2e/error-reports.spec.ts',
  'e2e/file-launcher.spec.ts',
  'e2e/home-hero.spec.ts',
  'e2e/motion.spec.ts',
];

const TOOL_ID = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_SPEC = /^src\/tools\/[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*\/tool\.e2e\.ts$/;

/**
 * Checks a parsed selection and returns it, or throws saying what is wrong.
 * `{ full: true }` needs nothing else; a narrowed one lists its tool routes,
 * their own test files and the cross-engine specs to keep.
 */
export function parseSelection(value, where = 'the selection') {
  const fail = (problem) => {
    throw new Error(`${where}: ${problem}. Run "pnpm e2e:affected" to write a new one.`);
  };
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail('not an object');
  if (value.version !== 1) fail('version must be 1');
  if (typeof value.full !== 'boolean') fail('"full" must be true or false');
  if (value.full) return { ...value, tools: [], toolSpecs: [], crossEngineSpecs: [] };
  const list = (key, valid) => {
    const items = value[key];
    if (!Array.isArray(items)) fail(`"${key}" must be a list`);
    const bad = items.filter((item) => typeof item !== 'string' || !valid(item));
    if (bad.length > 0) fail(`"${key}" has entries that are not allowed: ${bad.join(', ')}`);
    return [...new Set(items)];
  };
  return {
    ...value,
    tools: list('tools', (id) => TOOL_ID.test(id)),
    toolSpecs: list('toolSpecs', (file) => TOOL_SPEC.test(file)),
    crossEngineSpecs: list('crossEngineSpecs', (file) => CROSS_ENGINE_SPECS.includes(file)),
  };
}

/**
 * The narrowed selection the environment asks for, or null for a full run
 * (no E2E_SELECTION, or a selection that says `full`). Throws when the file
 * named is missing or malformed.
 */
export function readSelection(env = process.env, cwd = process.cwd()) {
  const file = env[SELECTION_ENV];
  if (!file) return null;
  const where = path.resolve(cwd, file);
  if (!existsSync(where)) {
    throw new Error(`${SELECTION_ENV} names ${file}, which does not exist.`);
  }
  let value;
  try {
    value = JSON.parse(readFileSync(where, 'utf8'));
  } catch (cause) {
    throw new Error(`${SELECTION_ENV}: ${file} is not valid JSON.`, { cause });
  }
  const selection = parseSelection(value, file);
  return selection.full ? null : selection;
}

/** A regular expression matching exactly this repository-relative file, for testMatch. */
export function fileMatcher(file) {
  return new RegExp(
    `(?:^|[\\\\/])${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', '[\\\\/]')}$`,
  );
}

/** Projects where every static page and host tool gets an axe-core accessibility scan. */
export const SCANS_EVERY_PAGE = ['desktop-light', 'phone-dark'];

/** Sample routes scanned in WebKit and Firefox too, one per page kind and tool shell. */
export const CROSS_ENGINE_SCANS = [
  '/',
  '/image/',
  '/settings/',
  'code/json-formatter', // text shell
  'image/image-resizer', // file shell
  'security/password-generator', // generator shell
  'calc/unit-converter', // calculator shell
  'text/word-counter', // inspector shell
  'design/css-gradient-generator', // visual shell
];

/**
 * Decides whether `e2e/smoke.spec.ts` runs an axe-core scan on `route` in `projectName`.
 *
 * Presets render their host tool's exact UI/DOM layout with different default field values,
 * so when a preset's host tool is already part of the current run (`testedToolIds`), scanning
 * the preset again is redundant. A preset tested without its host (e.g. a narrowed
 * `pnpm e2e:affected` run that touched only the preset) or with `E2E_AXE_EVERY_ENGINE=1`
 * still gets scanned. All non-axe smoke assertions always run on every preset.
 */
export function shouldScanAccessibility({
  route,
  projectName,
  presetOf = null,
  testedToolIds = null,
  everyEngine = false,
}) {
  if (everyEngine) return true;
  if (CROSS_ENGINE_SCANS.includes(route)) return true;
  if (presetOf && presetOf !== route && testedToolIds?.has(presetOf)) return false;
  return SCANS_EVERY_PAGE.includes(projectName);
}
