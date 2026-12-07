import { buildToolsCatalog } from '@/site/tools-catalog';

export const dynamic = 'force-static';

/**
 * Machine-readable catalog of every tool, category, task group and shortcut,
 * written to out/tools.json at build time for AI assistants and scripts.
 */
export function GET() {
  return Response.json(buildToolsCatalog());
}
