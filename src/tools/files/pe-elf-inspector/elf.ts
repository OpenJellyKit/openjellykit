import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { ByteReader, toSafe } from './reader';
import { s } from './strings';

/** What an ELF file says about itself (System V ABI, with the GNU extensions). */
export type ElfSection = {
  index: number;
  name: string;
  type: number;
  flags: number;
  address: bigint;
  offset: number | null;
  size: number | null;
  link: number;
};

export type ElfSegment = {
  type: number;
  flags: number;
  offset: number | null;
  vaddr: bigint;
  fileSize: number | null;
  memSize: number | null;
};

export type ElfSymbol = { name: string; binding: number; type: number };

export type ElfFile = {
  format: 'elf';
  bits: 32 | 64;
  littleEndian: boolean;
  osAbi: number;
  abiVersion: number;
  type: number;
  machine: number;
  entry: bigint;
  flags: number;
  sections: ElfSection[];
  segments: ElfSegment[];
  interpreter: string | null;
  needed: string[];
  soname: string | null;
  runpath: string | null;
  /** DF_1_PIE, or a DYN file with an interpreter. */
  pie: boolean;
  /** true: stack not executable; false: executable; null: no PT_GNU_STACK. */
  nxStack: boolean | null;
  relro: 'none' | 'partial' | 'full';
  stripped: boolean;
  buildId: string | null;
  imports: ElfSymbol[];
  /** Defined global and weak dynamic symbols. */
  exportCount: number;
};

export const SHT_SYMTAB = 2;
export const SHT_DYNAMIC = 6;
export const SHT_NOTE = 7;
export const SHT_DYNSYM = 11;
export const PT_LOAD = 1;
export const PT_DYNAMIC = 2;
export const PT_INTERP = 3;
export const PT_NOTE = 4;
export const PT_GNU_STACK = 0x6474e551;
export const PT_GNU_RELRO = 0x6474e552;
export const ET_DYN = 3;

const DT_NEEDED = 1;
const DT_STRTAB = 5;
const DT_SONAME = 14;
const DT_RPATH = 15;
const DT_BIND_NOW = 24;
const DT_RUNPATH = 29;
const DT_FLAGS = 30;
const DT_FLAGS_1 = 0x6ffffffb;
const DF_BIND_NOW = 0x8;
const DF_1_NOW = 0x1;
const DF_1_PIE = 0x08000000;

/** Caps on counts read from the file, so a lying header cannot make the page loop for long. */
const MAX_SECTIONS = 65535;
const MAX_SEGMENTS = 65535;
const MAX_DYNAMIC = 100000;
const MAX_SYMBOLS = 500000;

export function isElf(bytes: Uint8Array): boolean {
  return bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46;
}

export function parseElf(bytes: Uint8Array): ElfFile {
  const elfClass = bytes[4];
  const data = bytes[5];
  if (elfClass !== 1 && elfClass !== 2) throw new ToolError(s.elfBadClass);
  if (data !== 1 && data !== 2) throw new ToolError(s.elfBadData);
  const bits = elfClass === 2 ? 64 : 32;
  const r = new ByteReader(bytes, data === 1);
  const wide = bits === 64;
  if (!r.has(0, wide ? 64 : 52)) throw new ToolError(s.truncatedHeader);

  const addr = (offset: number): bigint | null =>
    wide ? r.u64(offset) : ((value) => (value === null ? null : BigInt(value)))(r.u32(offset));
  const word = (offset: number): number | null => (wide ? toSafe(r.u64(offset)) : r.u32(offset));

  const type = r.u16(16) ?? 0;
  const machine = r.u16(18) ?? 0;
  const entry = addr(24) ?? 0n;
  const phoff = word(wide ? 32 : 28);
  const shoff = word(wide ? 40 : 32);
  const flags = r.u32(wide ? 48 : 36) ?? 0;
  const phentsize = r.u16(wide ? 54 : 42) ?? 0;
  let phnum = r.u16(wide ? 56 : 44) ?? 0;
  const shentsize = r.u16(wide ? 58 : 46) ?? 0;
  let shnum = r.u16(wide ? 60 : 48) ?? 0;
  let shstrndx = r.u16(wide ? 62 : 50) ?? 0;

  // Section headers.
  const sectionSize = wide ? 64 : 40;
  const sections: ElfSection[] = [];
  if (shoff && shentsize >= sectionSize) {
    // Extended numbering: counts too large for the header live in section 0.
    if (shnum === 0) shnum = Math.min(MAX_SECTIONS, word(shoff + (wide ? 32 : 20)) ?? 0);
    if (shstrndx === 0xffff) shstrndx = r.u32(shoff + (wide ? 40 : 24)) ?? 0;
    for (let index = 0; index < Math.min(shnum, MAX_SECTIONS); index++) {
      const at = shoff + index * shentsize;
      if (!r.has(at, sectionSize)) break;
      sections.push({
        index,
        name: '',
        type: r.u32(at + 4) ?? 0,
        flags: (wide ? toSafe(r.u64(at + 8)) : r.u32(at + 8)) ?? 0,
        address: addr(at + (wide ? 16 : 12)) ?? 0n,
        offset: word(at + (wide ? 24 : 16)),
        size: word(at + (wide ? 32 : 20)),
        link: r.u32(at + (wide ? 40 : 24)) ?? 0,
      });
    }
    const names = sections[shstrndx];
    if (names?.offset != null) {
      for (const section of sections) {
        const nameOffset = r.u32(shoff + section.index * shentsize);
        section.name = nameOffset === null ? '' : (r.cString(names.offset + nameOffset, 256) ?? '');
      }
    }
  }

  // Program headers.
  const segmentSize = wide ? 56 : 32;
  const segments: ElfSegment[] = [];
  if (phoff && phentsize >= segmentSize) {
    // PN_XNUM: the real count is in sh_info of section 0.
    if (phnum === 0xffff && sections[0] && shoff) phnum = r.u32(shoff + (wide ? 44 : 28)) ?? 0;
    for (let index = 0; index < Math.min(phnum, MAX_SEGMENTS); index++) {
      const at = phoff + index * phentsize;
      if (!r.has(at, segmentSize)) break;
      segments.push(
        wide
          ? {
              type: r.u32(at) ?? 0,
              flags: r.u32(at + 4) ?? 0,
              offset: word(at + 8),
              vaddr: r.u64(at + 16) ?? 0n,
              fileSize: word(at + 32),
              memSize: word(at + 40),
            }
          : {
              type: r.u32(at) ?? 0,
              offset: r.u32(at + 4),
              vaddr: BigInt(r.u32(at + 8) ?? 0),
              fileSize: r.u32(at + 16),
              memSize: r.u32(at + 20),
              flags: r.u32(at + 24) ?? 0,
            },
      );
    }
  }

  const toOffset = (vaddr: bigint): number | null => {
    for (const segment of segments) {
      if (segment.type !== PT_LOAD || segment.offset === null || segment.fileSize === null)
        continue;
      if (vaddr >= segment.vaddr && vaddr < segment.vaddr + BigInt(segment.fileSize)) {
        return segment.offset + Number(vaddr - segment.vaddr);
      }
    }
    return null;
  };

  const interpSegment = segments.find((segment) => segment.type === PT_INTERP);
  const interpreter =
    interpSegment?.offset != null
      ? r.cString(interpSegment.offset, interpSegment.fileSize ?? 4096)
      : null;

  // Dynamic section: libraries needed, run paths, binding flags.
  const dynamicSegment = segments.find((segment) => segment.type === PT_DYNAMIC);
  const dynamicSection = sections.find((section) => section.type === SHT_DYNAMIC);
  const dynOffset = dynamicSegment?.offset ?? dynamicSection?.offset ?? null;
  const dynSize = dynamicSegment?.fileSize ?? dynamicSection?.size ?? 0;
  const entrySize = wide ? 16 : 8;
  const dynamic: Array<{ tag: number; value: bigint }> = [];
  if (dynOffset !== null) {
    const count = Math.min(Math.floor(dynSize / entrySize), MAX_DYNAMIC);
    for (let index = 0; index < count; index++) {
      const at = dynOffset + index * entrySize;
      const tag = wide ? toSafe(r.u64(at)) : r.i32(at);
      const value = wide ? r.u64(at + 8) : ((v) => (v === null ? null : BigInt(v)))(r.u32(at + 4));
      if (tag === null || value === null || tag === 0) break;
      dynamic.push({ tag, value });
    }
  }
  const strtabVaddr = dynamic.find((entry) => entry.tag === DT_STRTAB)?.value;
  const linkedStrtab = dynamicSection ? sections[dynamicSection.link]?.offset : undefined;
  const dynstr = linkedStrtab ?? (strtabVaddr !== undefined ? toOffset(strtabVaddr) : null);
  const dynString = (value: bigint): string | null =>
    dynstr === null ? null : r.cString(dynstr + Number(value), 4096);
  const needed = dynamic
    .filter((entry) => entry.tag === DT_NEEDED)
    .map((entry) => dynString(entry.value))
    .filter((name): name is string => Boolean(name));
  const sonameEntry = dynamic.find((entry) => entry.tag === DT_SONAME);
  const runpathEntry =
    dynamic.find((entry) => entry.tag === DT_RUNPATH) ??
    dynamic.find((entry) => entry.tag === DT_RPATH);
  const flagsValue = Number(dynamic.find((entry) => entry.tag === DT_FLAGS)?.value ?? 0n);
  const flags1 = Number(dynamic.find((entry) => entry.tag === DT_FLAGS_1)?.value ?? 0n);
  const bindNow =
    dynamic.some((entry) => entry.tag === DT_BIND_NOW) ||
    (flagsValue & DF_BIND_NOW) !== 0 ||
    (flags1 & DF_1_NOW) !== 0;

  const stack = segments.find((segment) => segment.type === PT_GNU_STACK);
  const hasRelro = segments.some((segment) => segment.type === PT_GNU_RELRO);

  // Dynamic symbols: undefined ones are imports, defined global ones exports.
  const imports: ElfSymbol[] = [];
  let exportCount = 0;
  const dynsym = sections.find((section) => section.type === SHT_DYNSYM);
  const symStrings = dynsym ? sections[dynsym.link]?.offset : null;
  if (dynsym?.offset != null && dynsym.size !== null && symStrings != null) {
    const size = wide ? 24 : 16;
    const count = Math.min(Math.floor(dynsym.size / size), MAX_SYMBOLS);
    for (let index = 1; index < count; index++) {
      const at = dynsym.offset + index * size;
      if (!r.has(at, size)) break;
      const nameOffset = r.u32(at) ?? 0;
      const info = r.u8(at + (wide ? 4 : 12)) ?? 0;
      const shndx = r.u16(at + (wide ? 6 : 14)) ?? 0;
      const binding = info >> 4;
      if (nameOffset === 0) continue;
      if (shndx === 0) {
        const name = r.cString(symStrings + nameOffset, 1024);
        if (name) imports.push({ name, binding, type: info & 0xf });
      } else if (binding === 1 || binding === 2) {
        exportCount++;
      }
    }
  }

  return {
    format: 'elf',
    bits,
    littleEndian: data === 1,
    osAbi: bytes[7] ?? 0,
    abiVersion: bytes[8] ?? 0,
    type,
    machine,
    entry,
    flags,
    sections,
    segments,
    interpreter,
    needed,
    soname: sonameEntry ? dynString(sonameEntry.value) : null,
    runpath: runpathEntry ? dynString(runpathEntry.value) : null,
    pie: (flags1 & DF_1_PIE) !== 0 || (type === ET_DYN && interpreter !== null),
    nxStack: stack ? (stack.flags & 1) === 0 : null,
    relro: !hasRelro ? 'none' : bindNow ? 'full' : 'partial',
    stripped: sections.length > 0 && !sections.some((section) => section.type === SHT_SYMTAB),
    buildId: readBuildId(r, segments, sections),
    imports,
    exportCount,
  };
}

/** The GNU build ID note (type 3, owner "GNU"), from a PT_NOTE segment or a note section. */
function readBuildId(r: ByteReader, segments: ElfSegment[], sections: ElfSection[]): string | null {
  const areas = [
    ...segments
      .filter((segment) => segment.type === PT_NOTE)
      .map((segment) => [segment.offset, segment.fileSize] as const),
    ...sections
      .filter((section) => section.type === SHT_NOTE)
      .map((section) => [section.offset, section.size] as const),
  ];
  for (const [offset, size] of areas) {
    if (offset === null || size === null) continue;
    let at = offset;
    const end = Math.min(offset + size, r.length);
    let guard = 0;
    while (at + 12 <= end && guard++ < 1000) {
      const nameSize = r.u32(at) ?? 0;
      const descSize = r.u32(at + 4) ?? 0;
      const noteType = r.u32(at + 8) ?? 0;
      const nameAt = at + 12;
      const descAt = nameAt + align4(nameSize);
      if (descAt + descSize > end) break;
      const owner = r.fixedString(nameAt, nameSize);
      if (noteType === 3 && owner === code`GNU` && descSize > 0 && descSize <= 64) {
        let id = '';
        for (const byte of r.bytes.subarray(descAt, descAt + descSize))
          id += byte.toString(16).padStart(2, '0');
        return id;
      }
      at = descAt + align4(descSize);
    }
  }
  return null;
}

function align4(value: number): number {
  return Math.ceil(value / 4) * 4;
}
