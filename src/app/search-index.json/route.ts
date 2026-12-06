import { buildSearchIndex } from '@/site/search-index';

export const dynamic = 'force-static';

/**
 * The client-side search index (see src/site/search-index.ts). Written to
 * out/search-index.json at build time and fetched only when search is used.
 */
export function GET() {
  return Response.json(buildSearchIndex());
}
