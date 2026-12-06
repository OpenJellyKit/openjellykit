/* eslint-disable toolbox/no-hardcoded-strings -- part names, relationship types and file extensions, not text anyone reads; every message is in strings.ts. */
/**
 * The zip package: unpacked with caps on the number of entries, on each
 * entry and on the total, before anything is inflated (the sizes the zip
 * declares are the sizes the inflater writes into, so a lying header gets a
 * truncated part, never a bigger one). Relationship targets are resolved
 * inside the package only: one that climbs out of it resolves to nothing.
 */
import { formatBytes, formatNumber } from '@/lib/format';
import { ToolError } from '@/lib/errors';
import { s } from './strings';
import { attr, children, parseWith, xmlParser, type El } from './xml';

export const MAX_ENTRIES = 20_000;
/** Largest single part read: a picture or a slide. */
export const MAX_PART_BYTES = 200 * 1024 * 1024;
/** Largest XML part parsed. Real slides are a few hundred kilobytes. */
export const MAX_XML_BYTES = 32 * 1024 * 1024;
/** Most a presentation may unpack to, sound and video aside (they are never unpacked). */
export const MAX_UNPACKED_BYTES = 600 * 1024 * 1024;

/** Sound and video are never drawn; their bytes are not even unpacked. */
const SKIPPED_MEDIA =
  /\.(?:mp4|m4v|mov|wmv|avi|mpg|mpeg|mkv|webm|asf|flv|3gp|mp3|m4a|wav|wma|aac|ogg|oga|flac|aif|aiff|mid|midi|swf)$/i;

export type Relationship = {
  type: string;
  /** The part it points to, resolved inside the package; null when external or outside. */
  target: string | null;
  external: boolean;
};

export type Package = {
  has(part: string): boolean;
  bytes(part: string): Uint8Array | undefined;
  /**
   * Parsed XML of a part; undefined when the part is missing. Cached unless
   * `cache` is false (slides and notes, read once each, are not kept).
   */
  xml(part: string, cache?: boolean): El | undefined;
  rels(part: string): Map<string, Relationship>;
  /** Parts over the size limit, left unpacked. */
  oversized: ReadonlySet<string>;
};

/** True for an entry name that resolves inside the package. */
export function safeEntryName(name: string): boolean {
  if (name === '' || name.length > 1024) return false;
  if (name.startsWith('/') || name.includes('\\') || name.includes('\u0000')) return false;
  return !name
    .split('/')
    .some((segment) => segment === '..' || segment === '.' || segment === '__proto__');
}

/**
 * Resolves a relationship target against the folder of the part that holds
 * it. Null when the path climbs above the package root.
 */
export function resolveTarget(source: string, target: string): string | null {
  let decoded = target;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    decoded = target;
  }
  const base = decoded.startsWith('/') ? [] : source.split('/').slice(0, -1);
  const parts = [...base];
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return parts.length === 0 ? null : parts.join('/');
}

/** Where a part's relationships live: `ppt/slides/slide1.xml` → `ppt/slides/_rels/slide1.xml.rels`. */
export function relsPath(part: string): string {
  const slash = part.lastIndexOf('/');
  return `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
}

/**
 * Bytes an entry takes once unpacked. A stored entry is copied at its stored
 * size whatever its declared size says, so that is what it costs; entries
 * that share one stored region would otherwise each cost nothing.
 */
export function unpackedSize(file: {
  size: number;
  originalSize: number;
  compression: number;
}): number {
  return file.compression === 0 ? Math.max(file.size, file.originalSize) : file.originalSize;
}

function isOldContainer(bytes: Uint8Array): boolean {
  return [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every(
    (byte, index) => bytes[index] === byte,
  );
}

/** Unpacks a .pptx. Throws ToolError for what is not one, and for archives over the caps. */
export async function openPackage(data: Uint8Array): Promise<Package> {
  if (isOldContainer(data)) throw new ToolError(s.oldOrProtected);
  const [{ unzipSync }, parser] = await Promise.all([import('fflate'), xmlParser()]);
  let entries = 0;
  let total = 0;
  const oversized = new Set<string>();
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter(file) {
        entries += 1;
        // Thrown, not skipped: a zip64 directory can claim four billion entries, and walking them all freezes the worker.
        if (entries > MAX_ENTRIES) {
          throw new ToolError(s.tooManyEntries(formatNumber(MAX_ENTRIES, 0)));
        }
        if (!safeEntryName(file.name) || file.name.endsWith('/')) return false;
        if (SKIPPED_MEDIA.test(file.name)) return false;
        const size = unpackedSize(file);
        if (size > MAX_PART_BYTES) {
          oversized.add(file.name);
          return false;
        }
        total += size;
        if (total > MAX_UNPACKED_BYTES) {
          throw new ToolError(s.unpacksTooLarge(formatBytes(MAX_UNPACKED_BYTES)));
        }
        return true;
      },
    });
  } catch (cause) {
    if (cause instanceof ToolError) throw cause;
    throw new ToolError(s.notAPptx, { cause });
  }

  const parts = new Map<string, Uint8Array>(Object.entries(files));
  const lowerNames = new Map<string, string>();
  for (const name of parts.keys()) lowerNames.set(name.toLowerCase(), name);
  // Part names are case-insensitive in the packaging standard.
  const find = (part: string): string | undefined =>
    parts.has(part) ? part : lowerNames.get(part.toLowerCase());

  const parsed = new Map<string, El | undefined>();
  const relsCache = new Map<string, Map<string, Relationship>>();

  const pkg: Package = {
    oversized,
    has: (part) => find(part) !== undefined,
    bytes: (part) => {
      const name = find(part);
      return name === undefined ? undefined : parts.get(name);
    },
    xml(part, cache = true) {
      const name = find(part);
      if (name === undefined) {
        if (oversized.has(part)) throw new ToolError(s.partTooLarge(part));
        return undefined;
      }
      if (parsed.has(name)) return parsed.get(name);
      const bytes = parts.get(name) as Uint8Array;
      if (bytes.byteLength > MAX_XML_BYTES) throw new ToolError(s.partTooLarge(name));
      const element = parseWith(parser, bytes, name);
      if (cache) parsed.set(name, element);
      return element;
    },
    rels(part) {
      const cached = relsCache.get(part);
      if (cached) return cached;
      const map = new Map<string, Relationship>();
      const root = pkg.xml(relsPath(part));
      for (const rel of children(root, 'Relationship')) {
        const id = attr(rel, 'Id');
        const target = attr(rel, 'Target');
        if (!id || target === undefined || map.has(id)) continue;
        const external = attr(rel, 'TargetMode') === 'External';
        map.set(id, {
          type: attr(rel, 'Type') ?? '',
          target: external ? null : resolveTarget(part, target),
          external,
        });
      }
      relsCache.set(part, map);
      return map;
    },
  };
  return pkg;
}

/** The first relationship of a type, by the type's last path segment (`slideLayout`). */
export function relOfType(rels: Map<string, Relationship>, kind: string): Relationship | undefined {
  for (const rel of rels.values()) if (rel.type.endsWith(`/${kind}`)) return rel;
  return undefined;
}
