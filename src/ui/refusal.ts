/**
 * What the dropzone says about files it turned away, and where it sends them. Everything here is
 * loaded on the first refusal: the kind table and the list of tools never touch a page that
 * refuses nothing. Names and types of files are used here and nowhere else; nothing is sent.
 */
import type { RouteTool } from '@/lib/file-routes';
import { s } from '@/strings/ui/dropzone';

export type RefusalRoute = { href: string; text: string };

export type Refusal = {
  title: string;
  /** One line per refused file, at most three, then how many more. */
  lines: string[];
  /** Up to two tools that can take the files instead. Empty when none is known (yet). */
  routes: RefusalRoute[];
};

/** At most this many refused files are named; the rest are counted. */
const NAMED = 3;

type Here = { title: string; href: string; accept: readonly string[] };
type RefusedFile = { name: string; type: string };

/** The notice for refused files: who cannot take what, by kind. */
export async function describeRefusal(files: readonly RefusedFile[], here: Here): Promise<Refusal> {
  const { kindOfFile } = await import('@/lib/file-routes');
  const lines = files.slice(0, NAMED).map((file) => {
    const kind = kindOfFile(file);
    return kind
      ? s.cannotTakeKind(here.title, file.name, kind.label)
      : s.cannotTake(here.title, file.name);
  });
  if (files.length > NAMED) lines.push(s.andMore(files.length - NAMED));
  const first = files[0];
  const title =
    files.length === 1 && first ? s.notAddedOne(first.name) : s.notAddedMany(files.length);
  return { title, lines, routes: [] };
}

let routeList: Promise<RouteTool[]> | null = null;

/** The tools list, fetched once per visit. A failed fetch (offline, say) is not remembered. */
function loadRoutes(): Promise<RouteTool[]> {
  routeList ??= (async () => {
    const { decodeFileRoutes, FILE_ROUTES_PATH } = await import('@/lib/file-routes');
    const response = await fetch(FILE_ROUTES_PATH);
    if (!response.ok) throw new Error(String(response.status));
    return decodeFileRoutes(await response.json());
  })().catch((error: unknown) => {
    routeList = null;
    throw error;
  });
  return routeList;
}

/**
 * Up to two tools for the refused files, best first across their kinds. Resolves to none when the
 * list cannot be had; the notice then offers a way to every tool instead.
 */
export async function refusalRoutes(
  files: readonly RefusedFile[],
  here: Here,
): Promise<RefusalRoute[]> {
  const [{ kindOfFile, routesFor }, tools] = await Promise.all([
    import('@/lib/file-routes'),
    loadRoutes(),
  ]);
  const picked = new Map<string, RefusalRoute>();
  for (const file of files) {
    const kind = kindOfFile(file);
    if (!kind) continue;
    for (const tool of routesFor(kind, tools, here)) {
      if (!picked.has(tool.href)) {
        picked.set(tool.href, { href: tool.href, text: s.useTool(tool.action, tool.title) });
      }
    }
    if (picked.size >= 2) break;
  }
  return [...picked.values()].slice(0, 2);
}
