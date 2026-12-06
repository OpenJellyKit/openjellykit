import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const ELF_MACHINES: Record<number, string> = {
  2: 'SPARC',
  3: 'x86 (32-bit)',
  8: 'MIPS',
  20: 'PowerPC',
  21: 'PowerPC 64',
  22: 'IBM S/390',
  40: 'ARM (32-bit)',
  42: 'SuperH',
  43: 'SPARC V9',
  50: 'Itanium',
  62: 'x86-64',
  183: 'ARM64 (AArch64)',
  243: 'RISC-V',
  247: 'eBPF',
  258: 'LoongArch',
};

const ELF_OS_ABI: Record<number, string> = {
  0: 'System V',
  1: 'HP-UX',
  2: 'NetBSD',
  3: 'Linux (GNU)',
  6: 'Solaris',
  9: 'FreeBSD',
  12: 'OpenBSD',
  97: 'ARM',
  255: 'Standalone',
};

const ELF_TYPES: Record<number, string> = {
  0: 'No type',
  1: 'Relocatable object (.o)',
  2: 'Executable',
  3: 'Shared object',
  4: 'Core dump',
};

const SECTION_TYPES: Record<number, string> = {
  0: 'NULL',
  1: 'PROGBITS',
  2: 'SYMTAB',
  3: 'STRTAB',
  4: 'RELA',
  5: 'HASH',
  6: 'DYNAMIC',
  7: 'NOTE',
  8: 'NOBITS',
  9: 'REL',
  11: 'DYNSYM',
  14: 'INIT_ARRAY',
  15: 'FINI_ARRAY',
  16: 'PREINIT_ARRAY',
  17: 'GROUP',
  18: 'SYMTAB_SHNDX',
  0x6ffffff6: 'GNU_HASH',
  0x6ffffffd: 'VERDEF',
  0x6ffffffe: 'VERNEED',
  0x6fffffff: 'VERSYM',
};

const SEGMENT_TYPES: Record<number, string> = {
  0: 'NULL',
  1: 'LOAD',
  2: 'DYNAMIC',
  3: 'INTERP',
  4: 'NOTE',
  5: 'SHLIB',
  6: 'PHDR',
  7: 'TLS',
  0x6474e550: 'GNU_EH_FRAME',
  0x6474e551: 'GNU_STACK',
  0x6474e552: 'GNU_RELRO',
  0x6474e553: 'GNU_PROPERTY',
};

const PE_MACHINES: Record<number, string> = {
  0x0: 'Any',
  0x14c: 'x86 (32-bit)',
  0x8664: 'x86-64',
  0x1c0: 'ARM (32-bit)',
  0x1c4: 'ARM Thumb-2 (32-bit)',
  0xaa64: 'ARM64',
  0xa641: 'ARM64EC',
  0xa64e: 'ARM64X',
  0x200: 'Itanium',
  0xebc: 'EFI byte code',
  0x5032: 'RISC-V (32-bit)',
  0x5064: 'RISC-V (64-bit)',
};

const SUBSYSTEMS: Record<number, string> = {
  1: 'Native (driver or system process)',
  2: 'Windows GUI',
  3: 'Windows console',
  5: 'OS/2 console',
  7: 'POSIX console',
  9: 'Windows CE GUI',
  10: 'EFI application',
  11: 'EFI boot service driver',
  12: 'EFI runtime driver',
  13: 'EFI ROM',
  14: 'Xbox',
  16: 'Windows boot application',
};

const unknown = (value: number) => `Unknown (0x${value.toString(16)})`;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/pe-elf-inspector', {
  dropTitle: 'Drop a program or library',
  dropHint:
    'Windows .exe, .dll and .sys files, or Linux executables, .so libraries and .o objects.',
  resultTitle: 'Executable',
  emptyHint:
    'Choose a Windows PE or Linux ELF file to see its architecture, sections, imports and protections.',

  emptyFile: 'This file is empty.',
  machO: 'This is a macOS or iOS program (Mach-O). This tool reads Windows PE and Linux ELF files.',
  notExecutable:
    'This is not a Windows PE or Linux ELF file: it does not start with the MZ or ELF signature.',
  dosOnly:
    'This is an MS-DOS program with no Windows PE header, so there are no sections or imports to show.',
  badOptionalHeader: 'This PE file’s optional header has an unknown format.',
  truncatedHeader: 'This file is cut short: its header is incomplete.',
  elfBadClass: 'This ELF file declares neither 32-bit nor 64-bit.',
  elfBadData: 'This ELF file declares neither little-endian nor big-endian byte order.',

  elfMachine: (code: number) => ELF_MACHINES[code] ?? unknown(code),
  elfOsAbi: (code: number) => ELF_OS_ABI[code] ?? unknown(code),
  elfType: (code: number) => ELF_TYPES[code] ?? unknown(code),
  sectionType: (code: number) => SECTION_TYPES[code] ?? unknown(code),
  segmentType: (code: number) => SEGMENT_TYPES[code] ?? unknown(code),
  peMachine: (code: number) => PE_MACHINES[code] ?? unknown(code),
  subsystem: (code: number) => SUBSYSTEMS[code] ?? unknown(code),

  format: 'Format',
  architecture: 'Architecture',
  kind: 'Kind',
  header: 'Header',
  protections: 'Protections',
  littleEndian: 'Little-endian',
  bigEndian: 'Big-endian',
  byteOrder: 'Byte order',
  osAbi: 'OS / ABI',
  entryPoint: 'Entry point',
  flags: 'Flags',
  interpreter: 'Interpreter',
  soname: 'Library name (SONAME)',
  runpath: 'Library search path',
  buildId: 'Build ID',
  pie: 'Position-independent (ASLR)',
  nxStack: 'Non-executable stack',
  relro: 'RELRO',
  relroValue: (value: 'none' | 'partial' | 'full') =>
    value === 'full' ? 'Full' : value === 'partial' ? 'Partial' : 'None',
  stripped: 'Symbols stripped',
  unknownValue: 'Not stated',
  yes: 'Yes',
  no: 'No',

  sections: 'Sections',
  segments: 'Segments (program headers)',
  name: 'Name',
  type: 'Type',
  address: 'Address',
  offset: 'Offset',
  size: 'Size',
  fileSize: 'In file',
  memSize: 'In memory',
  neededLibraries: 'Libraries needed',
  library: 'Library',
  importedSymbols: 'Imported symbols',
  symbol: 'Symbol',
  binding: 'Binding',
  bindingName: (value: number) => (value === 1 ? 'Global' : value === 2 ? 'Weak' : 'Local'),
  noImports: 'This file imports nothing: it is statically linked or needs no libraries.',
  moreRows: (count: number) => `${pluralize(count, 'more row')} not shown.`,

  elfKind: (type: number, pie: boolean, hasInterpreter: boolean) =>
    type === 3 && pie
      ? 'Position-independent executable'
      : type === 3 && !hasInterpreter
        ? 'Shared library'
        : (ELF_TYPES[type] ?? unknown(type)),
  elfSummary: (bits: number, kind: string, machine: string) =>
    `ELF ${bits}-bit ${kind.toLowerCase()} for ${machine}.`,

  peKind: (dll: boolean, subsystem: number) =>
    dll ? 'Library (DLL)' : subsystem === 1 ? 'Driver or native program' : 'Program (EXE)',
  peSummary: (format: string, kind: string, machine: string, subsystem: string) =>
    `${format} ${kind.toLowerCase()} for ${machine}, ${subsystem} subsystem.`,
  subsystemLabel: 'Subsystem',
  linkedAt: 'Linked at',
  timestampIsHash: (hex: string) => `${hex} (a reproducible build: a hash, not a date)`,
  utcDate: (date: string) => `${date} UTC`,
  linkerVersion: 'Linker version',
  minimumOs: 'Minimum Windows version',
  imageBase: 'Image base',
  imageSize: 'Size in memory',
  checksum: 'Checksum',
  notSet: 'Not set',
  characteristics: 'Characteristics',
  aslr: 'ASLR (dynamic base)',
  highEntropy: 'High-entropy ASLR',
  dep: 'DEP (NX compatible)',
  cfg: 'Control Flow Guard',
  safeSeh: 'Structured exception handlers',
  sehNone: 'None used',
  sehUsed: 'Used',
  signature: 'Authenticode signature',
  signaturePresent: 'Present (not verified here)',
  absent: 'Absent',
  dotnet: '.NET assembly',
  dotnetYes: 'Yes: managed code, with a CLR header',
  pdb: 'Debug symbols (PDB)',
  pdbGuid: 'PDB GUID',
  rawSize: 'In file',
  virtualSize: 'In memory',
  importedDlls: 'Imported libraries',
  functions: 'Functions',
  importedFunctions: 'Imported functions',
  dll: 'Library',
  functionName: 'Function',
  delayLoaded: (name: string) => `${name} (delay-loaded)`,
  byOrdinal: (ordinal: number) => `Ordinal ${ordinal}`,
  importsCapped: (count: number) =>
    `Only the first ${pluralize(count, 'import')} were read; this file lists more.`,
  exports: 'Exported functions',
  exportsOf: (name: string) => `Exported functions of ${name}`,
  ordinal: 'Ordinal',
  forwardedTo: (name: string, target: string) => `${name} (forwarded to ${target})`,
  ordinalOnly: (count: number) => `${pluralize(count, 'function')} exported by ordinal only.`,
  dllFlags: 'DLL',
  largeAddress: 'Large address aware',
  relocsStripped: 'Relocations stripped',
  system: 'System file',
  debugStripped: 'Debug info stripped',
});
