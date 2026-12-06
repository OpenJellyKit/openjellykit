/**
 * Ids and paths of tools. Kept in a module with no imports of its own, so that
 * client components can build a link to a tool without also downloading the
 * category list that the rest of lib/tool.ts needs for validation.
 */

type ToolRef = { category: string; slug: string };

export function toolId(tool: ToolRef): string {
  return `${tool.category}/${tool.slug}`;
}

/** Site path for a tool id or a tool. Always ends in a slash. */
export function toolPath(tool: string | ToolRef): string {
  return `/${typeof tool === 'string' ? tool : toolId(tool)}/`;
}
