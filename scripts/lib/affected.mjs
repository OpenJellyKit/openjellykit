/**
 * Which routes a change can affect: the pure half of `pnpm e2e:affected`.
 *
 * Given the files a change touched and a description of the tree (the tools,
 * the engines and who imports them, which built pages link to which tools), it
 * decides between a narrowed run and the full sweep. It errs one way only:
 * anything it cannot trace to particular tools selects the full sweep, so it
 * can never answer "nothing affected" for a change that reaches every page.
 *
 *   src/tools/<category>/<slug>/…   that tool, and every preset of it. If the
 *                                   change is to meta.ts, also every tool page
 *                                   that links to it (its card shows its copy).
 *                                   A tool that no longer exists (deleted or
 *                                   renamed away): every tool in its category
 *                                   and every tool whose meta.ts names it, the
 *                                   pages that may have shown its card.
 *   src/engines/<family>/…          every tool that imports the engine,
 *                                   directly or through other engines, and
 *                                   their presets. An engine that code outside
 *                                   src/tools and src/engines imports (a shared
 *                                   component) reaches every page: full sweep.
 *   docs/, *.md at the top level    nothing a page loads
 *   anything else                   full sweep: shared code (src/lib, src/ui,
 *                                   src/shells, src/site, src/app, src/strings,
 *                                   src/sw, src/content…), scripts, e2e,
 *                                   configuration, package.json, the lockfile,
 *                                   vercel.json, public/, .github/
 *
 * The site's own pages (home, categories, settings…) and the site-level specs
 * run in every narrowed run as well; the caller adds those.
 */

import { engineClosure } from './engine-imports.mjs';

const TOOL_PATH = /^src\/tools\/([a-z]+)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(.+)$/;
const ENGINE_PATH = /^src\/engines\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(.+)$/;
/** Files no page is built from. Everything not listed here or above is shared. */
const NO_ROUTE_EFFECT = [/^docs\//, /^[^/]+\.md$/];

/**
 * What one changed path is: part of a tool folder, part of an engine, a file
 * no page is built from, or shared (with the area named, for the message).
 */
export function classifyPath(file) {
  const tool = TOOL_PATH.exec(file);
  if (tool) return { kind: 'tool', id: `${tool[1]}/${tool[2]}`, file: tool[3] };
  const engine = ENGINE_PATH.exec(file);
  if (engine) return { kind: 'engine', family: engine[1] };
  if (NO_ROUTE_EFFECT.some((pattern) => pattern.test(file))) return { kind: 'none' };
  const parts = file.split('/');
  const area = parts[0] === 'src' && parts.length > 2 ? `src/${parts[1]}` : parts[0];
  return { kind: 'shared', area: parts.length > 1 ? `${area}/` : area };
}

/** A path as git prints it, relative to the repository and with forward slashes. */
function normalise(file) {
  return file.replaceAll('\\', '/').replace(/^\.\//, '');
}

/**
 * Decides what to test.
 *
 * @param {object} input
 * @param {string[]} input.changed      paths the change added, modified or deleted
 *                                      (a rename is its old path and its new one)
 * @param {{ id: string, preset: string | null }[]} input.tools   the tools in the tree now
 * @param {Record<string, string[]>} input.toolEngines   tool id → families its code imports
 * @param {Record<string, string[]>} input.engineEngines family → families its code imports;
 *                                      every engine in the tree now has a key
 * @param {string[]} input.sharedEngines families imported by code outside src/tools and src/engines
 * @param {Record<string, string[]> | null} input.linkedFrom  tool id → the tool pages whose
 *                                      built HTML links to it; null when there is no build
 * @param {Record<string, string[]>} input.namedBy   tool id → the tools whose meta.ts names it
 *                                      (needed for tools that no longer exist)
 * @param {string[]} input.withOwnSpec  ids of the routes that have a tool.e2e.ts
 * @param {{ file: string, text: string }[]} input.crossEngineSpecs  the other-engine specs
 */
export function selectAffected(input) {
  const {
    changed,
    tools,
    toolEngines,
    engineEngines,
    sharedEngines,
    linkedFrom,
    namedBy,
    withOwnSpec,
    crossEngineSpecs,
  } = input;
  const ids = new Set(tools.map((tool) => tool.id));
  const presetsOf = new Map();
  for (const tool of tools) {
    if (!tool.preset) continue;
    presetsOf.set(tool.preset, [...(presetsOf.get(tool.preset) ?? []), tool.id]);
  }
  const families = new Set(Object.keys(engineEngines));
  const importsOf = (family) => engineEngines[family] ?? [];

  const shared = [];
  const ignored = [];
  const toolFolders = new Set();
  const metaChanged = new Set();
  const removedTools = new Set();
  const engines = new Set();
  for (const raw of changed) {
    const file = normalise(raw);
    if (!file) continue;
    const what = classifyPath(file);
    if (what.kind === 'shared') shared.push({ file, area: what.area });
    else if (what.kind === 'none') ignored.push(file);
    else if (what.kind === 'engine') engines.add(what.family);
    else if (!ids.has(what.id)) removedTools.add(what.id);
    else {
      toolFolders.add(what.id);
      if (what.file === 'meta.ts') metaChanged.add(what.id);
    }
  }

  const base = { changed: changed.length, ignored };
  if (shared.length > 0) {
    const areas = [...new Set(shared.map(({ area }) => area))];
    return full(base, [
      `${shared.length} changed file${shared.length === 1 ? '' : 's'} in shared code or configuration (${areas.join(', ')}), which every page can depend on: ${shared
        .slice(0, 5)
        .map(({ file }) => file)
        .join(', ')}${shared.length > 5 ? ', …' : ''}`,
    ]);
  }

  const reachedByShared = new Set(engineClosure(sharedEngines, importsOf));
  const sharedHits = [...engines].filter((family) => reachedByShared.has(family)).sort();
  if (sharedHits.length > 0) {
    return full(base, [
      `src/engines/${sharedHits.join(', src/engines/')} ${sharedHits.length === 1 ? 'is' : 'are'} imported by shared code outside src/tools, which every page can depend on`,
    ]);
  }
  if (metaChanged.size > 0 && linkedFrom === null) {
    return full(base, [
      `a tool's meta.ts changed and there is no build to read which pages show its card (run "pnpm build" first)`,
    ]);
  }

  const affected = new Map();
  const add = (id, why) => {
    if (ids.has(id) && !affected.has(id)) affected.set(id, why);
  };
  for (const id of [...toolFolders].sort()) add(id, 'tool folder');

  const engineUsers = new Map();
  for (const tool of tools) {
    if (tool.preset) continue;
    const reached = engineClosure(toolEngines[tool.id] ?? [], importsOf);
    const hits = reached.filter((family) => engines.has(family));
    if (hits.length === 0) continue;
    add(tool.id, 'engine');
    for (const family of hits) engineUsers.set(family, (engineUsers.get(family) ?? 0) + 1);
  }

  // A preset runs its host's code, and takes its host's copy where it has none of its own.
  for (const id of [...affected.keys()]) {
    for (const preset of presetsOf.get(id) ?? []) add(preset, 'preset');
  }

  for (const id of [...metaChanged].sort()) {
    for (const page of linkedFrom?.[id] ?? []) add(page, 'card');
  }
  for (const id of [...removedTools].sort()) {
    const category = id.split('/')[0];
    for (const tool of tools) if (tool.id.startsWith(`${category}/`)) add(tool.id, 'removed');
    for (const other of namedBy[id] ?? []) add(other, 'removed');
  }

  const selected = [...affected.keys()].sort();
  const own = new Set(withOwnSpec);
  const keptSpecs = crossEngineSpecs
    .filter(({ text }) => {
      const normalized = text.replaceAll('\\/', '/');
      return selected.some((id) => normalized.includes(id));
    })
    .map(({ file }) => file);
  const count = (why) => [...affected.values()].filter((reason) => reason === why).length;
  return {
    full: false,
    reasons: [],
    ...base,
    tools: selected,
    toolSpecs: selected.filter((id) => own.has(id)).map((id) => `src/tools/${id}/tool.e2e.ts`),
    crossEngineSpecs: keptSpecs,
    sources: {
      toolFolders: [...toolFolders].sort(),
      engines: [...engines].sort().map((family) => ({
        family,
        tools: engineUsers.get(family) ?? 0,
        exists: families.has(family),
      })),
      removedTools: [...removedTools].sort(),
      presets: count('preset'),
      cards: count('card'),
      removedNeighbours: count('removed'),
    },
  };
}

function full(base, reasons) {
  return { full: true, reasons, ...base, tools: [], toolSpecs: [], crossEngineSpecs: [] };
}

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The decision in a few lines, for the terminal and the CI summary. */
export function describeSelection(selection) {
  if (selection.full) {
    return [`Full sweep: ${selection.reasons.join('; ')}.`];
  }
  const { sources } = selection;
  const causes = [];
  if (sources.engines.length > 0) causes.push(plural(sources.engines.length, 'engine'));
  if (sources.toolFolders.length > 0)
    causes.push(plural(sources.toolFolders.length, 'tool folder'));
  if (sources.removedTools.length > 0) {
    causes.push(plural(sources.removedTools.length, 'removed tool'));
  }
  const head =
    causes.length > 0
      ? `${plural(selection.tools.length, 'route')} affected by ${causes.join(' and ')}; full sweep not needed.`
      : `No tool route affected (${plural(selection.changed, 'changed file')}, none of them a tool, an engine or shared code); full sweep not needed.`;
  const lines = [head];
  for (const { family, tools, exists } of sources.engines) {
    lines.push(
      `  engine ${family}: ${exists ? `used by ${plural(tools, 'tool')}` : 'removed; no tool imports it now'}`,
    );
  }
  if (sources.toolFolders.length > 0) {
    lines.push(`  tool folders: ${sources.toolFolders.join(', ')}`);
  }
  if (sources.removedTools.length > 0) {
    lines.push(
      `  removed: ${sources.removedTools.join(', ')} (${plural(sources.removedNeighbours, 'tool')} of the same category or naming it in meta.ts, which may have shown its card)`,
    );
  }
  if (sources.presets > 0) lines.push(`  ${plural(sources.presets, 'preset')} of affected tools`);
  if (sources.cards > 0) {
    lines.push(
      `  ${plural(sources.cards, 'tool page')} showing the card of a tool whose meta.ts changed`,
    );
  }
  if (selection.ignored.length > 0) {
    lines.push(`  ${plural(selection.ignored.length, 'file')} no page is built from (docs)`);
  }
  lines.push(
    `  always: the site's own pages in every browser, and the site-level specs in Chromium`,
  );
  lines.push(
    `  ${plural(selection.toolSpecs.length, 'tool.e2e.ts file')}${selection.crossEngineSpecs.length > 0 ? `; in WebKit and Firefox also ${selection.crossEngineSpecs.join(', ')} (they use an affected tool)` : ''}`,
  );
  return lines;
}
