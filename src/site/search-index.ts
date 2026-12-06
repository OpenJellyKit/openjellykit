/**
 * Builds the client-side search index: one compact row per tool, plus the
 * file-kind words that let search read "X to Y". Server and tests only: it
 * reads the registry and the whole file-kind table.
 */
import { FILE_KINDS, kindsForToken, type AcceptToken } from '@/lib/file-kinds';
import { toolId } from '@/lib/tool';
import { allTools } from './registry';
import type { SearchIndexFile } from './search-answer';

const kindIndex = new Map(FILE_KINDS.map((kind, index) => [kind.id, index]));

/**
 * The kinds a list of tokens selects, as positions in the index's kind table.
 * "Any file" is left out: a tool that takes anything is not what someone
 * asking for "mp4 to mp3" means.
 */
function kindPositions(tokens: readonly AcceptToken[] | undefined): number[] {
  const positions = new Set<number>();
  for (const token of tokens ?? []) {
    if (token === '*') continue;
    for (const kind of kindsForToken(token)) {
      const position = kindIndex.get(kind.id);
      if (position !== undefined) positions.add(position);
    }
  }
  return [...positions].sort((a, b) => a - b);
}

export function buildSearchIndex(): SearchIndexFile {
  return {
    v: 2,
    kinds: FILE_KINDS.map((kind) => [kind.id, kind.family, kind.extensions.join(' ')]),
    tools: allTools.map((tool) => {
      const intent = tool.accepts?.intent;
      return [
        toolId(tool),
        tool.title,
        tool.description,
        tool.keywords.join('|'),
        kindPositions(tool.accepts?.kinds),
        kindPositions(tool.produces?.kinds),
        tool.preset?.of ?? '',
        intent === 'convert' || intent === 'extract' ? 1 : 0,
      ];
    }),
  };
}
