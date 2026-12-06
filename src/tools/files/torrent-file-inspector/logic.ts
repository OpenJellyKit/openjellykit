import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { decodeBencode, decodeText, type BValue } from './bencode';
import type { Options } from './options';
import { s } from './strings';

export type TorrentFile = {
  path: string;
  size: number;
  /** A BEP 47 padding file: filler for piece alignment, never written to disk by clients. */
  padding: boolean;
};

export type Torrent = {
  name: string;
  files: TorrentFile[];
  /** Bytes of real content, padding excluded. */
  totalSize: number;
  pieceLength: number;
  /** Count of v1 piece hashes, or null for a v2-only torrent. */
  pieceCount: number | null;
  version: 'v1' | 'v2' | 'hybrid';
  infoHashV1: string | null;
  infoHashV2: string | null;
  isPrivate: boolean;
  trackers: string[][];
  webSeeds: string[];
  createdBy: string | null;
  /** Seconds since 1970, as stored. */
  creationDate: number | null;
  comment: string | null;
  source: string | null;
  /** Padding files listed, kept apart from the content count. */
  paddingFiles: number;
};

/** More files than this are listed only as a count; the table would be unreadable anyway. */
export const MAX_LISTED_FILES = 1000;

function dict(value: BValue | undefined): Map<string, BValue> | null {
  return value?.kind === 'dict' ? value.entries : null;
}

function int(value: BValue | undefined): number | null {
  return value?.kind === 'int' ? value.value : null;
}

function text(value: BValue | undefined): string | null {
  return value?.kind === 'bytes' ? decodeText(value.value) : null;
}

function list(value: BValue | undefined): BValue[] {
  return value?.kind === 'list' ? value.items : [];
}

/** A UTF-8 copy of a field (BEP 3 extensions such as `name.utf-8`) wins over the plain one. */
function preferUtf8(entries: Map<string, BValue>, key: string): string | null {
  return text(entries.get(`${key}.utf-8`)) ?? text(entries.get(key));
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

async function digestHex(algorithm: 'SHA-1' | 'SHA-256', bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new ToolError(s.noCrypto);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return toHex(new Uint8Array(await subtle.digest(algorithm, copy)));
}

function pathOf(parts: BValue[]): string {
  return parts
    .map((part) => text(part) ?? '')
    .filter((part) => part !== '')
    .join('/');
}

/** Walks a v2 `file tree`: folders are dictionaries; a file is the dictionary under the key "". */
function walkFileTree(tree: Map<string, BValue>, prefix: string[], out: TorrentFile[]): void {
  for (const [name, child] of tree) {
    const entries = dict(child);
    if (!entries) continue;
    const leaf = name === '' ? entries : null;
    if (leaf) {
      out.push({ path: prefix.join('/'), size: int(leaf.get('length')) ?? 0, padding: false });
      continue;
    }
    walkFileTree(entries, [...prefix, name], out);
  }
}

function readTrackers(root: Map<string, BValue>): string[][] {
  const tiers: string[][] = [];
  const seen = new Set<string>();
  for (const tier of list(root.get('announce-list'))) {
    const urls: string[] = [];
    for (const entry of list(tier)) {
      const url = text(entry);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
    if (urls.length > 0) tiers.push(urls);
  }
  const announce = text(root.get('announce'));
  // Clients ignore `announce` when `announce-list` is present, but list it if it is new.
  if (announce && !seen.has(announce)) tiers.unshift([announce]);
  return tiers;
}

function readWebSeeds(root: Map<string, BValue>): string[] {
  const value = root.get('url-list');
  if (value?.kind === 'bytes') {
    const url = decodeText(value.value);
    return url ? [url] : [];
  }
  return list(value)
    .map((entry) => text(entry))
    .filter((url): url is string => Boolean(url));
}

export async function parseTorrent(bytes: Uint8Array): Promise<Torrent> {
  const root = decodeBencode(bytes);
  const top = dict(root);
  if (!top) throw new ToolError(s.notTorrent);
  const infoValue = top.get('info');
  const info = dict(infoValue);
  if (!info || infoValue?.kind !== 'dict') throw new ToolError(s.noInfo);

  const pieceLength = int(info.get(code`piece length`));
  if (pieceLength === null || pieceLength <= 0) throw new ToolError(s.noPieceLength);

  const name = preferUtf8(info, 'name') ?? '';
  const metaVersion = int(info.get(code`meta version`));
  const pieces = info.get('pieces');
  const hasV1 = pieces?.kind === 'bytes';
  const tree = dict(info.get(code`file tree`));
  const hasV2 = metaVersion === 2 && tree !== null;
  if (!hasV1 && !hasV2) throw new ToolError(s.noPieces);
  if (hasV1 && pieces.value.length % 20 !== 0) throw new ToolError(s.badPieces);

  const files: TorrentFile[] = [];
  const singleLength = int(info.get('length'));
  const fileList = info.get('files');
  if (hasV1 && fileList?.kind === 'list') {
    for (const entry of fileList.items) {
      const fields = dict(entry);
      if (!fields) continue;
      const parts = list(fields.get('path.utf-8')).length
        ? list(fields.get('path.utf-8'))
        : list(fields.get('path'));
      const attr = text(fields.get('attr')) ?? '';
      files.push({
        path: [name, pathOf(parts)].filter(Boolean).join('/'),
        size: int(fields.get('length')) ?? 0,
        padding: attr.includes('p'),
      });
    }
  } else if (hasV1 && singleLength !== null) {
    files.push({ path: name, size: singleLength, padding: false });
  } else if (tree) {
    walkFileTree(tree, [], files);
    // A multi-file v2 torrent roots its tree at the folder named by `name`.
    if (files.length > 1 || (files[0] && files[0].path !== name)) {
      for (const file of files) file.path = [name, file.path].filter(Boolean).join('/');
    }
  } else {
    throw new ToolError(s.noFiles);
  }
  if (files.some((file) => file.size < 0)) throw new ToolError(s.negativeSize);

  const infoBytes = bytes.subarray(infoValue.start, infoValue.end);
  const [infoHashV1, infoHashV2] = await Promise.all([
    hasV1 ? digestHex('SHA-1', infoBytes) : Promise.resolve(null),
    hasV2 ? digestHex('SHA-256', infoBytes) : Promise.resolve(null),
  ]);

  const content = files.filter((file) => !file.padding);
  return {
    name,
    files,
    totalSize: content.reduce((sum, file) => sum + file.size, 0),
    pieceLength,
    pieceCount: hasV1 ? pieces.value.length / 20 : null,
    version: hasV1 && hasV2 ? 'hybrid' : hasV2 ? 'v2' : 'v1',
    infoHashV1,
    infoHashV2,
    isPrivate: int(info.get('private')) === 1,
    trackers: readTrackers(top),
    webSeeds: readWebSeeds(top),
    createdBy: text(top.get(code`created by`)),
    creationDate: int(top.get(code`creation date`)),
    comment: preferUtf8(top, 'comment'),
    source: text(info.get('source')),
    paddingFiles: files.length - content.length,
  };
}

/** A magnet link (BEP 9, and BEP 52 for v2) that opens the same torrent. */
export function magnetLink(torrent: Torrent, withTrackers: boolean): string {
  const params: string[] = [];
  if (torrent.infoHashV1) params.push(code`xt=urn:btih:${torrent.infoHashV1}`);
  // The multihash prefix 12 20 names SHA-256 with a 32-byte digest.
  if (torrent.infoHashV2) params.push(code`xt=urn:btmh:1220${torrent.infoHashV2}`);
  if (torrent.name) params.push(code`dn=${encodeURIComponent(torrent.name)}`);
  if (withTrackers) {
    for (const url of torrent.trackers.flat()) params.push(code`tr=${encodeURIComponent(url)}`);
    for (const url of torrent.webSeeds) params.push(code`ws=${encodeURIComponent(url)}`);
  }
  return code`magnet:?${params.join('&')}`;
}

function formatDate(seconds: number): string {
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return String(seconds);
  return s.utcDate(date.toISOString().slice(0, 19).replace('T', ' '));
}

export function torrentReadout(torrent: Torrent, options: Options): Readout {
  const content = torrent.files.filter((file) => !file.padding);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.totalSize, value: formatBytes(torrent.totalSize) },
        { label: s.files, value: formatNumber(content.length, 0) },
        {
          label: s.pieces,
          value:
            torrent.pieceCount === null
              ? formatBytes(torrent.pieceLength)
              : formatNumber(torrent.pieceCount, 0),
          hint:
            torrent.pieceCount === null
              ? s.pieceSizeHint
              : s.eachPiece(formatBytes(torrent.pieceLength)),
        },
      ],
    },
  ];

  const rows: ReadoutRow[] = [{ label: s.name, value: torrent.name || s.unnamed, copy: true }];
  if (torrent.infoHashV1)
    rows.push({ label: s.infoHashV1, value: torrent.infoHashV1, mono: true, copy: true });
  if (torrent.infoHashV2)
    rows.push({ label: s.infoHashV2, value: torrent.infoHashV2, mono: true, copy: true });
  rows.push({ label: s.version, value: s.versionName(torrent.version) });
  rows.push({ label: s.pieceSize, value: formatBytes(torrent.pieceLength), mono: true });
  rows.push({
    label: s.privateLabel,
    value: torrent.isPrivate ? s.yes : s.no,
    hint: torrent.isPrivate ? s.privateHint : undefined,
  });
  if (torrent.createdBy) rows.push({ label: s.createdBy, value: torrent.createdBy });
  if (torrent.creationDate !== null)
    rows.push({ label: s.createdOn, value: formatDate(torrent.creationDate), mono: true });
  if (torrent.comment) rows.push({ label: s.comment, value: torrent.comment });
  if (torrent.source) rows.push({ label: s.source, value: torrent.source });
  sections.push({ kind: 'rows', title: s.details, rows });

  sections.push({
    kind: 'code',
    title: s.magnet,
    text: magnetLink(torrent, options.trackers),
    wrap: true,
  });

  if (torrent.trackers.length > 0) {
    sections.push({
      kind: 'table',
      title: s.trackers,
      columns: [s.tier, s.address],
      rows: torrent.trackers.flatMap((tier, index) =>
        tier.map((url) => [formatNumber(index + 1, 0), url]),
      ),
      numeric: [0],
    });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.noTrackers });
  }
  if (torrent.webSeeds.length > 0) {
    sections.push({
      kind: 'table',
      title: s.webSeeds,
      columns: [s.address],
      rows: torrent.webSeeds.map((url) => [url]),
    });
  }

  sections.push({
    kind: 'table',
    title: s.fileList,
    columns: [s.path, s.size],
    rows: content.slice(0, MAX_LISTED_FILES).map((file) => [file.path, formatBytes(file.size)]),
    numeric: [1],
  });
  if (content.length > MAX_LISTED_FILES)
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.moreFiles(content.length - MAX_LISTED_FILES),
    });
  if (torrent.paddingFiles > 0)
    sections.push({ kind: 'note', tone: 'info', text: s.paddingNote(torrent.paddingFiles) });

  return {
    summary: {
      tone: 'ok',
      text: s.summary(torrent.name || s.unnamed, content.length, formatBytes(torrent.totalSize)),
    },
    sections,
  };
}

export async function inspectTorrent(bytes: Uint8Array, options: Options): Promise<Readout> {
  return torrentReadout(await parseTorrent(bytes), options);
}
