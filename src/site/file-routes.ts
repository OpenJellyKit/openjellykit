/**
 * The tools a refused file can be sent to, for /file-routes.json (see `@/lib/file-routes`).
 * Server only: it reads the registry.
 */
import type { RouteTool } from '@/lib/file-routes';
import { toolPath } from '@/lib/tool-path';
import { allTools } from './registry';

/** Every tool that takes files, presets left out: a preset is its host with other settings. */
export function routeTools(): RouteTool[] {
  const out: RouteTool[] = [];
  for (const tool of allTools) {
    const accepts = tool.accepts;
    if (tool.preset || !accepts || accepts.kinds.length === 0) continue;
    out.push({
      href: toolPath(tool),
      title: tool.title,
      action: accepts.action,
      relevance: accepts.relevance,
      accepts: accepts.kinds,
      produces: tool.produces?.kinds ?? [],
    });
  }
  return out;
}
