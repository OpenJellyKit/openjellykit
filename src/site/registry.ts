/**
 * The tool registry, for server components and tests only.
 *
 * It wraps the generated list of every tool's meta. Never import this from a
 * client component: that would ship all metadata to the browser. Client code
 * gets what it needs as props, or from /search-index.json on demand.
 *
 * Everything here hands out resolved tools: a preset already carries its
 * host's flags and whatever else it did not declare, so pages, the sitemap and
 * the search index treat every route alike.
 */
import { categories, isCategoryId, type CategoryId } from '@/content/categories';
import { presetHostFields } from '@/generated/preset-fields';
import { registryEntries } from '@/generated/registry';
import { acceptList } from '@/lib/file-kinds';
import {
  isPreset,
  resolveTool,
  toolId,
  validatePreset,
  validateToolMeta,
  type ResolvedTool,
} from '@/lib/tool';
import { titleProblem } from '@/lib/page-copy';
import { siteConfig } from '@/site.config';
import { toolDocumentTitle } from './metadata';
import type { ToolRuntime } from '@/ui/tool-runtime';

export type RegistryProblem = { id: string; problems: string[] };

const metaById = new Map(
  registryEntries.map((entry) => [`${entry.category}/${entry.slug}`, entry.meta]),
);

/**
 * Every validation problem in the registry (or in `entries`, for tests).
 * Empty when all metas are valid.
 */
export function findRegistryProblems(
  entries: readonly (typeof registryEntries)[number][] = registryEntries,
): RegistryProblem[] {
  const found: RegistryProblem[] = [];
  // Titles are unique across the site, so listings and search results are unambiguous.
  const titles = new Map<string, string>();
  for (const entry of entries) {
    const { meta } = entry;
    const problems = validateToolMeta(
      meta,
      { category: entry.category, slug: entry.slug },
      { siteName: siteConfig.name },
    );
    // The page title is the tool's title with its category and the site name, so it is
    // measured here, where the configured name is known.
    if (isCategoryId(meta.category)) {
      const title = titleProblem(toolDocumentTitle({ title: meta.title, category: meta.category }));
      if (title) problems.push(title);
    }
    if (isPreset(meta)) {
      // The generator chose this route's code from how meta.ts is written.
      // What the module evaluates to must name the same host.
      if (entry.preset !== meta.preset.of) {
        problems.push(
          `preset.of is "${meta.preset.of}", but the registry generator read "${entry.preset ?? 'no preset'}" from the file: write it as a plain string literal`,
        );
      }
      problems.push(
        ...validatePreset(meta, {
          meta: metaById.get(meta.preset.of),
          fields: presetHostFields[meta.preset.of],
        }),
      );
    } else if (entry.preset !== null) {
      problems.push('the file declares a preset that its default export does not have');
    }
    const id = `${entry.category}/${entry.slug}`;
    const title = meta.title.trim().toLowerCase();
    const holder = titles.get(title);
    if (holder) {
      problems.push(
        `title "${meta.title}" is already the title of ${holder}: titles must be unique across the site`,
      );
    } else {
      titles.set(title, id);
    }
    if (problems.length > 0) found.push({ id, problems });
  }
  return found;
}

function assertValid(): void {
  const found = findRegistryProblems();
  if (found.length === 0) return;
  const report = found
    .map(
      ({ id, problems }) =>
        `  src/tools/${id}/meta.ts\n${problems.map((p) => `    - ${p}`).join('\n')}`,
    )
    .join('\n');
  throw new Error(`Invalid tool metadata:\n${report}`);
}

// Fail the build, not the visitor: a bad meta.ts stops `next build` here.
if (process.env.NODE_ENV === 'production') assertValid();

/** All tools, presets included, sorted by title. */
export const allTools: readonly ResolvedTool[] = registryEntries
  .map((entry) =>
    resolveTool(entry.meta, isPreset(entry.meta) ? metaById.get(entry.meta.preset.of) : undefined),
  )
  .toSorted((a, b) => a.title.localeCompare(b.title));

const byId = new Map(allTools.map((tool) => [toolId(tool), tool]));

const byCategory = new Map<CategoryId, ResolvedTool[]>(
  categories.map((category) => [category.id, []]),
);
const primaryByCategory = new Map<CategoryId, ResolvedTool[]>(
  categories.map((category) => [category.id, []]),
);
const presetsByCategory = new Map<CategoryId, ResolvedTool[]>(
  categories.map((category) => [category.id, []]),
);
for (const tool of allTools) {
  byCategory.get(tool.category)?.push(tool);
  (tool.preset ? presetsByCategory : primaryByCategory).get(tool.category)?.push(tool);
}

const presetsByHost = new Map<string, ResolvedTool[]>();
for (const tool of allTools) {
  if (!tool.preset) continue;
  const list = presetsByHost.get(tool.host) ?? [];
  list.push(tool);
  presetsByHost.set(tool.host, list);
}

export function getTool(category: string, slug: string): ResolvedTool | undefined {
  return byId.get(`${category}/${slug}`);
}

export function getToolById(id: string): ResolvedTool | undefined {
  return byId.get(id);
}

export function toolsInCategory(category: CategoryId): readonly ResolvedTool[] {
  return byCategory.get(category) ?? [];
}

export function toolCount(category?: CategoryId): number {
  return category ? toolsInCategory(category).length : allTools.length;
}

/**
 * A category's own tools, sorted by title: every route in it that is not a preset. These are
 * what a category page lists as cards; its presets are shown under the tools they open.
 */
export function primaryToolsInCategory(category: CategoryId): readonly ResolvedTool[] {
  return primaryByCategory.get(category) ?? [];
}

/** A category's preset routes, sorted by title. With its own tools they make `toolsInCategory`. */
export function presetToolsInCategory(category: CategoryId): readonly ResolvedTool[] {
  return presetsByCategory.get(category) ?? [];
}

export type PresetShelf = {
  /** The tool the presets open. It may live in another category than they do. */
  host: ResolvedTool | undefined;
  presets: readonly ResolvedTool[];
};

/**
 * A category's preset routes gathered under the tool each one opens: the tools with the most
 * presets first, then by the tool's title. Every preset of the category is on exactly one shelf.
 */
export function presetShelvesInCategory(category: CategoryId): readonly PresetShelf[] {
  const shelves = new Map<string, ResolvedTool[]>();
  for (const preset of presetToolsInCategory(category)) {
    const shelf = shelves.get(preset.host) ?? [];
    shelf.push(preset);
    shelves.set(preset.host, shelf);
  }
  return [...shelves]
    .map(([host, presets]) => ({ host: byId.get(host), presets }))
    .toSorted(
      (a, b) =>
        b.presets.length - a.presets.length ||
        (a.host?.title ?? '').localeCompare(b.host?.title ?? ''),
    );
}

/**
 * A few typical tools of a category: the ids given first, as long as they exist in that
 * category, then the category's own tools (not presets) in title order.
 */
export function exampleTools(
  category: CategoryId,
  preferred: readonly string[] = [],
  count = 3,
): ResolvedTool[] {
  const picked = new Map<string, ResolvedTool>();
  for (const id of preferred) {
    const tool = byId.get(id);
    if (tool?.category === category) picked.set(id, tool);
  }
  for (const tool of toolsInCategory(category)) {
    if (!tool.preset) picked.set(toolId(tool), tool);
  }
  return [...picked.values()].slice(0, count);
}

/** The preset routes of a tool, sorted by title. Empty for most tools. */
export function presetsOf(id: string): readonly ResolvedTool[] {
  return presetsByHost.get(id) ?? [];
}

/**
 * Tools to suggest next. A preset always offers its host first, because that
 * is where the rest of the options are. Then come the ones the author listed
 * (skipping any that do not exist yet), a host's own presets, and others from
 * the same category to fill the list.
 */
export function relatedTools(tool: ResolvedTool, limit = 6): ResolvedTool[] {
  const self = toolId(tool);
  const picked = new Map<string, ResolvedTool>();
  const offer = (id: string) => {
    const match = byId.get(id);
    if (match && id !== self && picked.size < limit) picked.set(id, match);
  };
  if (tool.preset) offer(tool.host);
  for (const id of tool.related) offer(id);
  for (const sibling of presetsOf(tool.host)) offer(toolId(sibling));
  for (const candidate of toolsInCategory(tool.category)) offer(toolId(candidate));
  return [...picked.values()];
}

/** Related ids that point at tools which do not exist (yet). For reporting. */
export function danglingRelated(): { id: string; missing: string[] }[] {
  const out: { id: string; missing: string[] }[] = [];
  for (const tool of allTools) {
    const missing = tool.related.filter((id) => !byId.has(id));
    if (missing.length > 0) out.push({ id: toolId(tool), missing });
  }
  return out;
}

/**
 * What a tool page hands to the tool it hosts: the plain data a shell needs
 * from meta.ts, with the file kinds already expanded so the kind table never
 * reaches the browser.
 */
export function toolRuntime(tool: ResolvedTool): ToolRuntime {
  const kinds = tool.accepts?.kinds ?? [];
  return {
    id: toolId(tool),
    title: tool.title,
    host: tool.host,
    ...(tool.preset ? { initialValues: tool.preset.values } : {}),
    ...(kinds.length > 0
      ? {
          files: {
            accept: acceptList(kinds),
            minFiles: tool.accepts?.minFiles ?? 1,
            ...(tool.accepts?.maxFiles === undefined ? {} : { maxFiles: tool.accepts.maxFiles }),
          },
        }
      : {}),
    ...(tool.limits ? { limits: tool.limits } : {}),
  };
}
