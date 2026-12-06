/*
 * A minimal writer of compound files, the container an Outlook `.msg` is
 * stored in: version 3, 512-byte sectors, one FAT of at most 109 sectors (a
 * file of about 7 MB), streams under 4,096 bytes in the mini stream as every
 * reader expects. It exists so the engine can build its own `.msg` samples
 * and test files; it is not a general writer.
 */

/** One entry of the file, in a flat list whose first item is the root. */
export type CompoundEntry = {
  /** At most 31 characters. */
  name: string;
  kind: 'root' | 'storage' | 'stream';
  /** A stream's content. */
  bytes?: Uint8Array;
  /** Indices of a root's or storage's direct children in the list. */
  children?: number[];
};

const SECTOR = 512;
const MINI_SECTOR = 64;
const MINI_CUTOFF = 4096;
const IDS_PER_SECTOR = SECTOR / 4;
const ENTRIES_PER_SECTOR = SECTOR / 128;
const HEADER_FAT_SLOTS = 109;
const FREE = 0xffffffff;
const END_OF_CHAIN = 0xfffffffe;
const FAT_SECTOR = 0xfffffffd;
const NO_ENTRY = 0xffffffff;
const TYPE = { root: 5, storage: 1, stream: 2 } as const;
const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** The order the format keeps siblings in: shorter names first, then by upper case. */
function compareNames(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  const left = a.toUpperCase();
  const right = b.toUpperCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Builds the compound file holding `entries`. Throws on a list it cannot write. */
export function writeCompoundFile(entries: readonly CompoundEntry[]): Uint8Array<ArrayBuffer> {
  if (entries[0]?.kind !== 'root') throw new Error('The first entry must be the root.');
  const count = entries.length;
  const left: number[] = new Array<number>(count).fill(NO_ENTRY);
  const right: number[] = new Array<number>(count).fill(NO_ENTRY);
  const child: number[] = new Array<number>(count).fill(NO_ENTRY);

  // Each storage's children as a balanced binary search tree, every node black.
  const tree = (sorted: number[]): number => {
    if (sorted.length === 0) return NO_ENTRY;
    const middle = sorted.length >> 1;
    const node = sorted[middle] ?? NO_ENTRY;
    left[node] = tree(sorted.slice(0, middle));
    right[node] = tree(sorted.slice(middle + 1));
    return node;
  };
  entries.forEach((entry, index) => {
    if (entry.name.length > 31) throw new Error('A compound file name has at most 31 characters.');
    const children = entry.kind === 'stream' ? [] : [...(entry.children ?? [])];
    for (const at of children) {
      if (!entries[at] || at === 0) throw new Error('A child must be another entry of the list.');
    }
    children.sort((a, b) => compareNames(entries[a]?.name ?? '', entries[b]?.name ?? ''));
    child[index] = tree(children);
  });

  // Small streams go in the mini stream, 64 bytes a mini sector.
  const start: number[] = new Array<number>(count).fill(END_OF_CHAIN);
  const miniFat: number[] = [];
  const large: number[] = [];
  entries.forEach((entry, index) => {
    const size = entry.kind === 'stream' ? (entry.bytes?.length ?? 0) : 0;
    if (size === 0) return;
    if (size >= MINI_CUTOFF) {
      large.push(index);
      return;
    }
    start[index] = miniFat.length;
    const sectors = Math.ceil(size / MINI_SECTOR);
    for (let k = 0; k < sectors; k += 1)
      miniFat.push(k === sectors - 1 ? END_OF_CHAIN : miniFat.length + 1);
  });

  const directorySectors = Math.ceil(count / ENTRIES_PER_SECTOR);
  const miniFatSectors = Math.ceil(miniFat.length / IDS_PER_SECTOR);
  const miniStreamBytes = miniFat.length * MINI_SECTOR;
  const miniStreamSectors = Math.ceil(miniStreamBytes / SECTOR);
  const largeSectors = large.map((index) =>
    Math.ceil((entries[index]?.bytes?.length ?? 0) / SECTOR),
  );
  const rest =
    directorySectors +
    miniFatSectors +
    miniStreamSectors +
    largeSectors.reduce((sum, sectors) => sum + sectors, 0);
  let fatSectors = 1;
  while (fatSectors * IDS_PER_SECTOR < fatSectors + rest) fatSectors += 1;
  if (fatSectors > HEADER_FAT_SLOTS) throw new Error('Too much content for this writer.');

  // Sectors in order: FAT, directory, mini FAT, mini stream, then each large stream.
  const fat: number[] = new Array<number>(fatSectors * IDS_PER_SECTOR).fill(FREE);
  for (let sector = 0; sector < fatSectors; sector += 1) fat[sector] = FAT_SECTOR;
  let next = fatSectors;
  const chain = (sectors: number): number => {
    const first = next;
    for (let k = 0; k < sectors; k += 1)
      fat[first + k] = k === sectors - 1 ? END_OF_CHAIN : first + k + 1;
    next += sectors;
    return sectors > 0 ? first : END_OF_CHAIN;
  };
  const directoryStart = chain(directorySectors);
  const miniFatStart = chain(miniFatSectors);
  const miniStreamStart = chain(miniStreamSectors);
  large.forEach((index, at) => {
    start[index] = chain(largeSectors[at] ?? 0);
  });

  const out = new Uint8Array((1 + next) * SECTOR);
  const view = new DataView(out.buffer);
  const sectorOffset = (sector: number) => (sector + 1) * SECTOR;

  out.set(SIGNATURE, 0);
  view.setUint16(24, 0x003e, true);
  view.setUint16(26, 3, true);
  view.setUint16(28, 0xfffe, true);
  view.setUint16(30, 9, true);
  view.setUint16(32, 6, true);
  view.setUint32(44, fatSectors, true);
  view.setUint32(48, directoryStart, true);
  view.setUint32(56, MINI_CUTOFF, true);
  view.setUint32(60, miniFatStart, true);
  view.setUint32(64, miniFatSectors, true);
  view.setUint32(68, END_OF_CHAIN, true);
  view.setUint32(72, 0, true);
  for (let slot = 0; slot < HEADER_FAT_SLOTS; slot += 1)
    view.setUint32(76 + slot * 4, slot < fatSectors ? slot : FREE, true);

  fat.forEach((value, index) => view.setUint32(SECTOR + index * 4, value, true));

  for (let index = 0; index < directorySectors * ENTRIES_PER_SECTOR; index += 1) {
    const at = sectorOffset(directoryStart) + index * 128;
    const entry = entries[index];
    view.setUint32(at + 68, entry ? (left[index] ?? NO_ENTRY) : NO_ENTRY, true);
    view.setUint32(at + 72, entry ? (right[index] ?? NO_ENTRY) : NO_ENTRY, true);
    view.setUint32(at + 76, entry ? (child[index] ?? NO_ENTRY) : NO_ENTRY, true);
    if (!entry) continue;
    for (let k = 0; k < entry.name.length; k += 1)
      view.setUint16(at + k * 2, entry.name.charCodeAt(k), true);
    view.setUint16(at + 64, (entry.name.length + 1) * 2, true);
    out[at + 66] = TYPE[entry.kind];
    out[at + 67] = 1;
    if (entry.kind === 'root') {
      view.setUint32(at + 116, miniStreamSectors > 0 ? miniStreamStart : END_OF_CHAIN, true);
      view.setUint32(at + 120, miniStreamBytes, true);
    } else if (entry.kind === 'stream') {
      view.setUint32(at + 116, start[index] ?? END_OF_CHAIN, true);
      view.setUint32(at + 120, entry.bytes?.length ?? 0, true);
    }
  }

  for (let index = 0; index < miniFatSectors * IDS_PER_SECTOR; index += 1)
    view.setUint32(sectorOffset(miniFatStart) + index * 4, miniFat[index] ?? FREE, true);

  entries.forEach((entry, index) => {
    const bytes = entry.kind === 'stream' ? entry.bytes : undefined;
    if (!bytes || bytes.length === 0) return;
    const at =
      bytes.length >= MINI_CUTOFF
        ? sectorOffset(start[index] ?? 0)
        : sectorOffset(miniStreamStart) + (start[index] ?? 0) * MINI_SECTOR;
    out.set(bytes, at);
  });
  return out;
}
