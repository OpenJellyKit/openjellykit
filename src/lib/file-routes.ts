/**
 * Where a file can go when the tool it was given to cannot take it.
 *
 * A tool that refuses a file (a photo given to Merge PDF) names the file's kind and offers up to
 * two tools that can take it, best first: tools that turn it into something the refusing tool
 * takes ("Make a PDF" for a photo given to Merge PDF), then the tools most people holding such a
 * file want. The tool list comes from /file-routes.json, written at build time from every tool's
 * `accepts` and `produces`; the kind table is `@/lib/file-kinds`. Both are loaded only when a file
 * is refused, so neither costs a page anything.
 *
 * This is the interim answer until the file launcher's own ranking lands. Pure: tested in Node.
 */
import {
  FILE_KINDS,
  kindById,
  kindsForExtension,
  kindsForToken,
  matchesToken,
  type FileKind,
} from './file-kinds';
import { extensionOf, matchesAccept } from './files';

export const FILE_ROUTES_PATH = '/file-routes.json';

/** One tool that takes files, as the route file lists it. Presets are left out. */
export type RouteTool = {
  href: string;
  title: string;
  /** What the person is choosing, verb first: "Make a PDF". */
  action: string;
  relevance: number;
  /** Kind tokens, as in `accepts.kinds`. */
  accepts: readonly string[];
  /** Kind tokens, as in `produces.kinds`. */
  produces: readonly string[];
};

/** Compact wire format of /file-routes.json: one row per tool, token lists joined by "|". */
export type FileRoutesFile = {
  v: 1;
  tools: [
    href: string,
    title: string,
    action: string,
    relevance: number,
    accepts: string,
    produces: string,
  ][];
};

export function encodeFileRoutes(tools: readonly RouteTool[]): FileRoutesFile {
  return {
    v: 1,
    tools: tools.map((tool) => [
      tool.href,
      tool.title,
      tool.action,
      tool.relevance,
      tool.accepts.join('|'),
      tool.produces.join('|'),
    ]),
  };
}

export function decodeFileRoutes(file: FileRoutesFile): RouteTool[] {
  if (file.v !== 1 || !Array.isArray(file.tools)) return [];
  const split = (list: string) => (list ? list.split('|') : []);
  return file.tools.map(([href, title, action, relevance, accepts, produces]) => ({
    href,
    title,
    action,
    relevance,
    accepts: split(accepts),
    produces: split(produces),
  }));
}

/**
 * What kind of file this is, from its name and then its declared type. The name comes first
 * because systems often report no type, or a generic one, for perfectly ordinary files. Null when
 * neither says anything the table knows.
 */
export function kindOfFile(file: { name: string; type: string }): FileKind | null {
  const type = file.type.toLowerCase();
  const byName = kindsForExtension(extensionOf(file.name));
  const named = byName.find((entry) => entry.id === type || entry.aliases?.includes(type));
  if (named) return named;
  if (byName[0]) return byName[0];
  if (!type || type === 'application/octet-stream') return null;
  return kindById(type) ?? FILE_KINDS.find((entry) => entry.aliases?.includes(type)) ?? null;
}

/** Whether a tool makes some kind of file that a tool taking `accept` would take. */
function feeds(tool: RouteTool, accept: readonly string[]): boolean {
  if (accept.length === 0) return false;
  return tool.produces.some((token) =>
    kindsForToken(token).some((entry) =>
      matchesAccept({ name: `file.${entry.extensions[0] ?? ''}`, type: entry.id }, accept),
    ),
  );
}

/**
 * Up to `max` tools for a refused file of kind `kind`. `here` is the refusing tool: its address
 * (never offered) and the list its file input accepts. Tools that turn the file into something
 * `here` takes come first, and when there are any, only they are offered; otherwise the tools that
 * take the file, most relevant first.
 */
export function routesFor(
  kind: FileKind,
  tools: readonly RouteTool[],
  here: { href: string; accept: readonly string[] },
  max = 2,
): RouteTool[] {
  const takers = tools
    .filter((tool) => tool.href !== here.href)
    .filter((tool) => tool.accepts.some((token) => matchesToken(token, kind)))
    .sort((a, b) => b.relevance - a.relevance || a.title.localeCompare(b.title));
  const feeders = takers.filter((tool) => feeds(tool, here.accept));
  return (feeders.length > 0 ? feeders : takers).slice(0, max);
}
