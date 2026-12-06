import { encodeFileRoutes } from '@/lib/file-routes';
import { routeTools } from '@/site/file-routes';

export const dynamic = 'force-static';

/**
 * Where a refused file can go: one compact row per tool that takes files. Written to
 * out/file-routes.json at build time and fetched only when a tool turns a file away.
 */
export function GET() {
  return Response.json(encodeFileRoutes(routeTools()));
}
