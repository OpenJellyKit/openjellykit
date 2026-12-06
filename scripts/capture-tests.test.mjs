import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A tool that records from the microphone, the camera or the screen shows its control only where
 * the browser has what it needs (the media-capture engine's `captureProblem`), and words in its
 * place elsewhere. Which browsers lack what does not follow from their names: Playwright's WebKit
 * on Linux has no MediaRecorder, so tests that clicked "Turn on microphone" without asking failed
 * there and only there. Every browser test of such a tool therefore starts from `captureChoice`
 * (e2e/support.ts), which proves whichever path this browser takes. These checks keep it so as
 * tools are added.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const TOOLS = path.join(ROOT, 'src', 'tools');

/** Every tool folder whose own code asks the capture engine what the browser can do. */
function captureTools() {
  const found = [];
  for (const category of readdirSync(TOOLS)) {
    const categoryDir = path.join(TOOLS, category);
    for (const slug of readdirSync(categoryDir)) {
      const dir = path.join(categoryDir, slug);
      const sources = readdirSync(dir).filter(
        (name) => /\.tsx?$/.test(name) && !/\.(test|e2e)\.ts$/.test(name),
      );
      const uses = sources.some((name) =>
        /\bcaptureProblem\(/.test(readFileSync(path.join(dir, name), 'utf8')),
      );
      if (uses) found.push({ id: `${category}/${slug}`, dir });
    }
  }
  return found;
}

/**
 * The top-level `test(` calls of a spec, each with its source up to the next one. A spec's tests
 * are written at the top level, so a line that starts with `test(` begins one.
 */
export function testBlocks(source) {
  const starts = [...source.matchAll(/^test(?:\.\w+)?\(\s*(['"`])(.*?)\1/gm)];
  return starts.map((match, index) => ({
    title: match[2],
    body: source.slice(match.index, starts[index + 1]?.index ?? source.length),
  }));
}

/** Names of the spec's own helpers that call captureChoice, so a test may call them instead. */
export function captureHelpers(source) {
  const names = new Set(['captureChoice']);
  for (const match of source.matchAll(
    // On the declaration's line, or on the indented line under it.
    /^(?:const|async function|function)\s+(\w+)[^\n]*(?:\n[ \t]+[^\n]*)?\bcaptureChoice\(/gm,
  )) {
    names.add(match[1]);
  }
  return names;
}

/** The tests of a spec that never ask captureChoice, directly or through a helper. */
export function testsWithoutChoice(source) {
  const helpers = [...captureHelpers(source)];
  return testBlocks(source)
    .filter(({ body }) => !helpers.some((name) => new RegExp(`\\b${name}\\(`).test(body)))
    .map(({ title }) => title);
}

describe('capture tool browser tests', () => {
  const tools = captureTools();

  it('finds the capture tools', () => {
    expect(tools.map((tool) => tool.id)).toEqual(
      expect.arrayContaining(['media/screen-recorder', 'media/voice-recorder']),
    );
  });

  it.each(tools.map((tool) => [tool.id, tool.dir]))(
    '%s: every test starts from captureChoice',
    (id, dir) => {
      const spec = path.join(dir, 'tool.e2e.ts');
      expect(existsSync(spec), `${id} has no tool.e2e.ts`).toBe(true);
      const source = readFileSync(spec, 'utf8');
      expect(testBlocks(source).length).toBeGreaterThan(0);
      expect(testsWithoutChoice(source), `${id}: tests that assume a capability`).toEqual([]);
      // The old way: reading one global and trusting the page to agree.
      expect(source).not.toMatch(/typeof MediaRecorder|typeof navigator\.mediaDevices/);
    },
  );
});

describe('testsWithoutChoice', () => {
  it('names a test that clicks the control without asking', () => {
    const source = [
      "const turnOn = (page) => page.getByRole('button', { name: 'Turn on camera' });",
      'const offered = (page) => captureChoice(page, turnOn(page), []);',
      '',
      "test('asks first', async ({ page }) => {",
      '  if (!(await offered(page))) return;',
      '  await turnOn(page).click();',
      '});',
      '',
      "test('asks directly', async ({ page }) => {",
      '  await captureChoice(page, turnOn(page), []);',
      '});',
      '',
      "test('assumes', async ({ page }) => {",
      '  await turnOn(page).click();',
      '});',
      '',
    ].join('\n');
    expect(testsWithoutChoice(source)).toEqual(['assumes']);
  });

  it('accepts a helper written as a function over two lines', () => {
    const source = [
      'async function offered(page) {',
      '  return captureChoice(page, x, []);',
      '}',
      "test('a', async ({ page }) => {",
      '  await offered(page);',
      '});',
    ].join('\n');
    expect(testsWithoutChoice(source)).toEqual([]);
  });
});
