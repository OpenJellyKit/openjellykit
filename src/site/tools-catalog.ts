/**
 * Builds the public machine-readable tool catalog served at `/tools.json`.
 * Server and tests only: reads the full tool registry and category groupings
 * at static export time so AI assistants, scripts and integrations can inspect
 * every tool without scraping HTML.
 */
import { categories, type CategoryId } from '@/content/categories';
import { groupTools } from '@/content/category-groups';
import type { AcceptToken, TextSignal, ToolIntent } from '@/lib/file-kinds';
import { TOOL_FLAGS, toolId, toolPath, type ResolvedTool, type ToolFlags } from '@/lib/tool';
import { absoluteUrl, siteConfig } from '@/site.config';
import { allTools, presetToolsInCategory, primaryToolsInCategory } from './registry';

export const TOOLS_CATALOG_VERSION = 1;

export type ToolsCatalogGroup = {
  id: string;
  label: string;
  url: string;
  tools: string[];
};

export type ToolsCatalogCategory = {
  id: CategoryId;
  name: string;
  label: string;
  description: string;
  url: string;
  toolCount: number;
  primaryToolCount: number;
  shortcutCount: number;
  groups: ToolsCatalogGroup[];
};

export type ToolsCatalogEntry = {
  id: string;
  slug: string;
  category: CategoryId;
  group?: string;
  title: string;
  description: string;
  url: string;
  keywords: string[];
  presetOf?: string;
  accepts?: {
    kinds: AcceptToken[];
    action: string;
    intent: ToolIntent;
    minFiles?: number;
    maxFiles?: number;
    text?: TextSignal[];
  };
  produces?: {
    kinds: AcceptToken[];
  };
  flags?: (keyof ToolFlags)[];
};

export type ToolsCatalogFile = {
  version: typeof TOOLS_CATALOG_VERSION;
  site: {
    name: string;
    url: string;
    description: string;
    license: 'MIT';
    repository?: string;
    offline: true;
    uploads: false;
  };
  toolCount: number;
  primaryToolCount: number;
  shortcutCount: number;
  categories: ToolsCatalogCategory[];
  tools: ToolsCatalogEntry[];
};

function activeFlags(tool: ResolvedTool): (keyof ToolFlags)[] {
  return TOOL_FLAGS.filter((flag) => tool.flags[flag] === true);
}

export function buildToolsCatalog(): ToolsCatalogFile {
  const groupByToolId = new Map<string, string>();

  const catalogCategories: ToolsCatalogCategory[] = categories.map((category) => {
    const primary = primaryToolsInCategory(category.id);
    const shortcuts = presetToolsInCategory(category.id);
    const groups = groupTools(category.id, primary);

    for (const group of groups) {
      for (const tool of group.tools) {
        groupByToolId.set(toolId(tool), group.id);
      }
    }

    return {
      id: category.id,
      name: category.name,
      label: category.label,
      description: category.description,
      url: absoluteUrl(`/${category.id}/`),
      toolCount: primary.length + shortcuts.length,
      primaryToolCount: primary.length,
      shortcutCount: shortcuts.length,
      groups: groups.map((group) => ({
        id: group.id,
        label: group.label,
        url: absoluteUrl(`/${category.id}/#${group.id}`),
        tools: group.tools.map((tool) => toolId(tool)),
      })),
    };
  });

  const tools: ToolsCatalogEntry[] = allTools.map((tool) => {
    const id = toolId(tool);
    const group = groupByToolId.get(id);
    const flags = activeFlags(tool);

    return {
      id,
      slug: tool.slug,
      category: tool.category,
      ...(group ? { group } : {}),
      title: tool.title,
      description: tool.description,
      url: absoluteUrl(toolPath(tool)),
      keywords: [...tool.keywords],
      ...(tool.preset ? { presetOf: tool.host } : {}),
      ...(tool.accepts
        ? {
            accepts: {
              kinds: [...tool.accepts.kinds],
              action: tool.accepts.action,
              intent: tool.accepts.intent,
              ...(tool.accepts.minFiles !== undefined ? { minFiles: tool.accepts.minFiles } : {}),
              ...(tool.accepts.maxFiles !== undefined ? { maxFiles: tool.accepts.maxFiles } : {}),
              ...(tool.accepts.text?.length ? { text: [...tool.accepts.text] } : {}),
            },
          }
        : {}),
      ...(tool.produces ? { produces: { kinds: [...tool.produces.kinds] } } : {}),
      ...(flags.length > 0 ? { flags } : {}),
    };
  });

  const shortcutCount = tools.filter((tool) => tool.presetOf !== undefined).length;

  return {
    version: TOOLS_CATALOG_VERSION,
    site: {
      name: siteConfig.name,
      url: absoluteUrl('/'),
      description: siteConfig.description,
      license: 'MIT',
      ...(siteConfig.repoUrl ? { repository: siteConfig.repoUrl } : {}),
      offline: true,
      uploads: false,
    },
    toolCount: tools.length,
    primaryToolCount: tools.length - shortcutCount,
    shortcutCount,
    categories: catalogCategories,
    tools,
  };
}
