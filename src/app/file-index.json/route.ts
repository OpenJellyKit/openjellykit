import { FILE_INDEX_VERSION, toIndexRow, type FileIndexFile } from '@/lib/file-rank';
import { allTools } from '@/site/registry';

export const dynamic = 'force-static';

/**
 * What the file launcher ranks: one compact row per tool that takes files or
 * recognises pasted text, built from each tool's meta.ts. Written to
 * out/file-index.json at build time and fetched the first time someone gives
 * the site a file, so it never weighs on a page.
 */
export function GET() {
  const index: FileIndexFile = {
    v: FILE_INDEX_VERSION,
    tools: allTools.map(toIndexRow).filter((row) => row !== null),
  };
  return Response.json(index);
}
