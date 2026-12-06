import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { isElf, parseElf, type ElfFile } from './elf';
import { IMAGE_FILE_DLL, MAX_IMPORTS, isMz, parsePe, type PeFile } from './pe';
import { hex } from './reader';
import { s } from './strings';

/** Longer tables are cut here, with a note: thousands of rows help no one reading a page. */
export const MAX_ROWS = 2000;

export type Executable = ElfFile | PeFile;

const MACH_O = [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe];

export function parseExecutable(bytes: Uint8Array): Executable {
  if (bytes.length === 0) throw new ToolError(s.emptyFile);
  if (isElf(bytes)) return parseElf(bytes);
  if (isMz(bytes)) return parsePe(bytes);
  if (bytes.length >= 4) {
    const magic = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
    if (MACH_O.includes(magic)) throw new ToolError(s.machO);
  }
  throw new ToolError(s.notExecutable);
}

function capped(rows: string[][], sections: ReadoutSection[]): string[][] {
  if (rows.length > MAX_ROWS) {
    sections.push({ kind: 'note', tone: 'info', text: s.moreRows(rows.length - MAX_ROWS) });
    return rows.slice(0, MAX_ROWS);
  }
  return rows;
}

function yesNo(value: boolean): string {
  return value ? s.yes : s.no;
}

function protection(label: string, on: boolean | null, good = true): ReadoutRow {
  if (on === null) return { label, value: s.unknownValue };
  return { label, value: yesNo(on), tone: on === good ? 'ok' : 'warn' };
}

function elfFlags(flags: number): string {
  let out = '';
  if (flags & 0x2) out += 'A';
  if (flags & 0x1) out += 'W';
  if (flags & 0x4) out += 'X';
  if (flags & 0x10) out += 'M';
  if (flags & 0x20) out += 'S';
  if (flags & 0x400) out += 'T';
  return code`${out}`;
}

function rwx(read: boolean, write: boolean, exec: boolean): string {
  return code`${read ? 'R' : '-'}${write ? 'W' : '-'}${exec ? 'X' : '-'}`;
}

function sizeOrDash(value: number | null): string {
  return value === null ? '–' : formatBytes(value);
}

export function elfReadout(elf: ElfFile): Readout {
  const kind = s.elfKind(elf.type, elf.pie, elf.interpreter !== null);
  const machine = s.elfMachine(elf.machine);
  const digits = elf.bits === 64 ? 16 : 8;

  const header: ReadoutRow[] = [
    { label: s.byteOrder, value: elf.littleEndian ? s.littleEndian : s.bigEndian },
    { label: s.osAbi, value: s.elfOsAbi(elf.osAbi) },
    { label: s.entryPoint, value: hex(elf.entry, digits), mono: true },
    { label: s.flags, value: hex(elf.flags, 8), mono: true },
  ];
  if (elf.interpreter) header.push({ label: s.interpreter, value: elf.interpreter, mono: true });
  if (elf.soname) header.push({ label: s.soname, value: elf.soname, mono: true });
  if (elf.runpath) header.push({ label: s.runpath, value: elf.runpath, mono: true });
  if (elf.buildId) header.push({ label: s.buildId, value: elf.buildId, mono: true, copy: true });

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.architecture, value: machine },
        { label: s.format, value: code`ELF${elf.bits}` },
        { label: s.kind, value: kind },
      ],
    },
    { kind: 'rows', title: s.header, rows: header },
  ];

  if (elf.type === 2 || elf.type === 3) {
    sections.push({
      kind: 'rows',
      title: s.protections,
      rows: [
        protection(s.pie, elf.type === 3 ? elf.pie || elf.interpreter === null : false),
        protection(s.nxStack, elf.nxStack),
        {
          label: s.relro,
          value: s.relroValue(elf.relro),
          tone: elf.relro === 'none' ? 'warn' : 'ok',
        },
        { label: s.stripped, value: yesNo(elf.stripped) },
      ],
    });
  }

  if (elf.needed.length > 0) {
    sections.push({
      kind: 'table',
      title: s.neededLibraries,
      columns: [s.library],
      rows: elf.needed.map((name) => [name]),
    });
  }
  if (elf.imports.length > 0) {
    const notes: ReadoutSection[] = [];
    const rows = capped(
      elf.imports.map((symbol) => [symbol.name, s.bindingName(symbol.binding)]),
      notes,
    );
    sections.push(
      { kind: 'table', title: s.importedSymbols, columns: [s.symbol, s.binding], rows },
      ...notes,
    );
  } else if (elf.type === 2 || elf.type === 3) {
    sections.push({ kind: 'note', tone: 'info', text: s.noImports });
  }

  if (elf.segments.length > 0) {
    sections.push({
      kind: 'table',
      title: s.segments,
      columns: [s.type, s.address, s.fileSize, s.memSize, s.flags],
      rows: elf.segments.map((segment) => [
        s.segmentType(segment.type),
        hex(segment.vaddr, digits),
        sizeOrDash(segment.fileSize),
        sizeOrDash(segment.memSize),
        rwx((segment.flags & 4) !== 0, (segment.flags & 2) !== 0, (segment.flags & 1) !== 0),
      ]),
      numeric: [2, 3],
    });
  }
  if (elf.sections.length > 0) {
    const notes: ReadoutSection[] = [];
    const rows = capped(
      elf.sections
        .filter((section) => section.index > 0)
        .map((section) => [
          section.name || '–',
          s.sectionType(section.type),
          hex(section.address, digits),
          sizeOrDash(section.size),
          elfFlags(section.flags),
        ]),
      notes,
    );
    sections.push(
      {
        kind: 'table',
        title: s.sections,
        columns: [s.name, s.type, s.address, s.size, s.flags],
        rows,
        numeric: [3],
      },
      ...notes,
    );
  }

  return { summary: { tone: 'ok', text: s.elfSummary(elf.bits, kind, machine) }, sections };
}

function formatTimestamp(seconds: number): string {
  return s.utcDate(new Date(seconds * 1000).toISOString().slice(0, 19).replace('T', ' '));
}

export function peReadout(pe: PeFile): Readout {
  const dll = (pe.characteristics & IMAGE_FILE_DLL) !== 0;
  const kind = s.peKind(dll, pe.subsystem);
  const machine = s.peMachine(pe.machine);
  const subsystem = s.subsystem(pe.subsystem);
  const format = pe.plus ? code`PE32+` : code`PE32`;
  const dllc = pe.dllCharacteristics;

  const coffFlags: string[] = [];
  if (pe.characteristics & 0x0020) coffFlags.push(s.largeAddress);
  if (pe.characteristics & 0x0001) coffFlags.push(s.relocsStripped);
  if (pe.characteristics & 0x0200) coffFlags.push(s.debugStripped);
  if (pe.characteristics & 0x1000) coffFlags.push(s.system);
  if (dll) coffFlags.push(s.dllFlags);

  const header: ReadoutRow[] = [
    { label: s.subsystemLabel, value: subsystem },
    {
      label: s.linkedAt,
      value: pe.reproducible
        ? s.timestampIsHash(hex(pe.timestamp, 8))
        : formatTimestamp(pe.timestamp),
      mono: true,
    },
    { label: s.linkerVersion, value: pe.linkerVersion, mono: true },
    { label: s.minimumOs, value: pe.subsystemVersion, mono: true },
    { label: s.entryPoint, value: hex(pe.entryPoint, 8), mono: true },
    { label: s.imageBase, value: hex(pe.imageBase, pe.plus ? 16 : 8), mono: true },
    { label: s.imageSize, value: formatBytes(pe.sizeOfImage) },
    { label: s.checksum, value: pe.checksum ? hex(pe.checksum, 8) : s.notSet, mono: true },
  ];
  if (coffFlags.length > 0) header.push({ label: s.characteristics, value: coffFlags.join(', ') });
  if (pe.dotnet) header.push({ label: s.dotnet, value: s.dotnetYes });
  if (pe.pdbPath) header.push({ label: s.pdb, value: pe.pdbPath, mono: true, copy: true });
  if (pe.pdbGuid) header.push({ label: s.pdbGuid, value: pe.pdbGuid, mono: true, copy: true });

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.architecture, value: machine },
        { label: s.format, value: format },
        { label: s.kind, value: kind },
      ],
    },
    { kind: 'rows', title: s.header, rows: header },
    {
      kind: 'rows',
      title: s.protections,
      rows: [
        protection(s.aslr, (dllc & 0x40) !== 0),
        ...(pe.plus ? [protection(s.highEntropy, (dllc & 0x20) !== 0)] : []),
        protection(s.dep, (dllc & 0x100) !== 0),
        protection(s.cfg, (dllc & 0x4000) !== 0),
        { label: s.safeSeh, value: dllc & 0x400 ? s.sehNone : s.sehUsed },
        {
          label: s.signature,
          value: pe.signed ? s.signaturePresent : s.absent,
          tone: pe.signed ? 'ok' : 'neutral',
        },
      ],
    },
  ];

  if (pe.imports.length > 0) {
    const perDll = new Map<string, number>();
    for (const item of pe.imports) {
      const key = item.delayed ? s.delayLoaded(item.dll) : item.dll;
      perDll.set(key, (perDll.get(key) ?? 0) + 1);
    }
    sections.push({
      kind: 'table',
      title: s.importedDlls,
      columns: [s.dll, s.functions],
      rows: [...perDll].map(([name, count]) => [name, formatNumber(count, 0)]),
      numeric: [1],
    });
    const notes: ReadoutSection[] = [];
    const rows = capped(
      pe.imports.map((item) => [item.delayed ? s.delayLoaded(item.dll) : item.dll, item.name]),
      notes,
    );
    sections.push(
      { kind: 'table', title: s.importedFunctions, columns: [s.dll, s.functionName], rows },
      ...notes,
    );
    if (pe.importsTruncated)
      sections.push({ kind: 'note', tone: 'warn', text: s.importsCapped(MAX_IMPORTS) });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.noImports });
  }

  if (pe.exports.length > 0 || pe.ordinalOnlyExports > 0) {
    const notes: ReadoutSection[] = [];
    const rows = capped(
      pe.exports.map((item) => [
        formatNumber(item.ordinal, 0),
        item.forwarder ? s.forwardedTo(item.name, item.forwarder) : item.name,
      ]),
      notes,
    );
    sections.push(
      {
        kind: 'table',
        title: pe.exportName ? s.exportsOf(pe.exportName) : s.exports,
        columns: [s.ordinal, s.name],
        rows,
        numeric: [0],
      },
      ...notes,
    );
    if (pe.ordinalOnlyExports > 0)
      sections.push({ kind: 'note', tone: 'info', text: s.ordinalOnly(pe.ordinalOnlyExports) });
  }

  sections.push({
    kind: 'table',
    title: s.sections,
    columns: [s.name, s.address, s.virtualSize, s.rawSize, s.flags],
    rows: pe.sections.map((section) => {
      const c = section.characteristics;
      return [
        section.name || '–',
        hex(section.virtualAddress, 8),
        formatBytes(section.virtualSize),
        formatBytes(section.rawSize),
        rwx((c & 0x40000000) !== 0, (c & 0x80000000) !== 0, (c & 0x20000000) !== 0),
      ];
    }),
    numeric: [2, 3],
  });

  return {
    summary: { tone: 'ok', text: s.peSummary(format, kind, machine, subsystem) },
    sections,
  };
}

export function inspectExecutable(bytes: Uint8Array): Readout {
  const parsed = parseExecutable(bytes);
  return parsed.format === 'elf' ? elfReadout(parsed) : peReadout(parsed);
}
