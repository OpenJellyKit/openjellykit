import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { parseElf } from './elf';
import { inspectExecutable, parseExecutable } from './logic';
import meta from './meta';
import { parsePe } from './pe';
import { s } from './strings';

/** A byte buffer with positioned little- or big-endian writes, for building test files by hand. */
class Image {
  readonly bytes: Uint8Array;
  private readonly view: DataView;
  constructor(
    size: number,
    private readonly le = true,
  ) {
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
  }
  u8(at: number, value: number) {
    this.view.setUint8(at, value);
  }
  u16(at: number, value: number) {
    this.view.setUint16(at, value, this.le);
  }
  u32(at: number, value: number) {
    this.view.setUint32(at, value, this.le);
  }
  u64(at: number, value: bigint | number) {
    this.view.setBigUint64(at, BigInt(value), this.le);
  }
  text(at: number, value: string) {
    this.bytes.set(new TextEncoder().encode(`${value}\0`), at);
  }
  raw(at: number, values: number[]) {
    this.bytes.set(values, at);
  }
}

type ElfOptions = { flags1?: number; stackFlags?: number; withRelro?: boolean };

/**
 * A small 64-bit Linux PIE laid out by hand, every offset worked out on paper:
 * header 0, program headers 64, .interp 400, .dynstr 432, .dynsym 488,
 * .dynamic 560, build-id note 656, .shstrtab 680, section headers 744.
 */
function buildElf64({ flags1 = 0x08000001, stackFlags = 6, withRelro = true }: ElfOptions = {}) {
  const f = new Image(1192);
  f.raw(0, [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 3, 0]);
  f.u16(16, 3); // ET_DYN
  f.u16(18, 62); // x86-64
  f.u32(20, 1);
  f.u64(24, 0x1040);
  f.u64(32, 64);
  f.u64(40, 744);
  f.u16(52, 64);
  f.u16(54, 56);
  f.u16(56, 6);
  f.u16(58, 64);
  f.u16(60, 7);
  f.u16(62, 6);

  const ph = (index: number, type: number, flags: number, offset: number, size: number) => {
    const at = 64 + index * 56;
    f.u32(at, type);
    f.u32(at + 4, flags);
    f.u64(at + 8, offset);
    f.u64(at + 16, offset);
    f.u64(at + 24, offset);
    f.u64(at + 32, size);
    f.u64(at + 40, size);
  };
  ph(0, 3, 4, 400, 28);
  ph(1, 1, 5, 0, 1192);
  ph(2, 2, 6, 560, 96);
  ph(3, 4, 4, 656, 24);
  ph(4, 0x6474e551, stackFlags, 0, 0);
  ph(5, withRelro ? 0x6474e552 : 0, 4, 560, 96);

  f.text(400, '/lib64/ld-linux-x86-64.so.2');
  f.text(432, '');
  f.text(433, 'libc.so.6');
  f.text(443, 'libm.so.6');
  f.text(453, 'puts');
  f.text(458, 'exported_fn');
  f.text(470, '$ORIGIN/lib');

  // Symbol 1: puts, global function, undefined. Symbol 2: exported_fn, defined.
  f.u32(488 + 24, 21);
  f.u8(488 + 24 + 4, 0x12);
  f.u16(488 + 24 + 6, 0);
  f.u32(488 + 48, 26);
  f.u8(488 + 48 + 4, 0x12);
  f.u16(488 + 48 + 6, 5);

  const dyn = (index: number, tag: number, value: number) => {
    f.u64(560 + index * 16, tag);
    f.u64(560 + index * 16 + 8, value);
  };
  dyn(0, 1, 1);
  dyn(1, 1, 11);
  dyn(2, 29, 38);
  dyn(3, 5, 432);
  dyn(4, 0x6ffffffb, flags1);

  f.u32(656, 4);
  f.u32(660, 8);
  f.u32(664, 3);
  f.text(668, 'GNU');
  f.raw(672, [0xde, 0xad, 0xbe, 0xef, 1, 2, 3, 4]);

  const names = '\0.interp\0.dynstr\0.dynsym\0.dynamic\0.note.gnu.build-id\0.shstrtab\0';
  f.raw(680, [...new TextEncoder().encode(names)]);

  const sh = (
    index: number,
    name: number,
    type: number,
    flags: number,
    offset: number,
    size: number,
    link = 0,
  ) => {
    const at = 744 + index * 64;
    f.u32(at, name);
    f.u32(at + 4, type);
    f.u64(at + 8, flags);
    f.u64(at + 16, offset);
    f.u64(at + 24, offset);
    f.u64(at + 32, size);
    f.u32(at + 40, link);
  };
  sh(1, 1, 1, 2, 400, 28);
  sh(2, 9, 3, 2, 432, 50);
  sh(3, 17, 11, 2, 488, 72, 2);
  sh(4, 25, 6, 3, 560, 96, 2);
  sh(5, 34, 7, 2, 656, 24);
  sh(6, 53, 3, 0, 680, 63);
  return f.bytes;
}

/**
 * A 64-bit Windows DLL laid out by hand: headers to 0x400, .text at RVA 0x1000
 * (file 0x400), .rdata at RVA 0x2000 (file 0x600) holding the import table,
 * the export table, a CodeView debug record and a delay-load table.
 */
function buildPe64({ reproducible = true } = {}) {
  const f = new Image(0xa00);
  f.raw(0, [0x4d, 0x5a]);
  f.u32(0x3c, 0x40);
  f.raw(0x40, [0x50, 0x45, 0, 0]);
  f.u16(0x44, 0x8664);
  f.u16(0x46, 2);
  f.u32(0x48, 1600000000);
  f.u16(0x54, 240);
  f.u16(0x56, 0x2022);
  const o = 0x58;
  f.u16(o, 0x20b);
  f.u8(o + 2, 14);
  f.u8(o + 3, 29);
  f.u32(o + 16, 0x1010);
  f.u64(o + 24, 0x180000000n);
  f.u32(o + 32, 0x1000);
  f.u32(o + 36, 0x200);
  f.u16(o + 48, 6);
  f.u16(o + 50, 1);
  f.u32(o + 56, 0x3000);
  f.u32(o + 60, 0x400);
  f.u16(o + 68, 2);
  f.u16(o + 70, 0x4160);
  f.u32(o + 108, 16);
  const dir = (index: number, rva: number, size: number) => {
    f.u32(o + 112 + index * 8, rva);
    f.u32(o + 112 + index * 8 + 4, size);
  };
  dir(0, 0x2100, 0x100);
  dir(1, 0x2000, 0x28);
  dir(4, 0x9f0, 8);
  dir(6, 0x2200, reproducible ? 56 : 28);
  dir(13, 0x2300, 64);

  const sec = (index: number, name: string, va: number, raw: number, chars: number) => {
    const at = o + 240 + index * 40;
    f.text(at, name);
    f.u32(at + 8, index === 0 ? 0x100 : 0x400);
    f.u32(at + 12, va);
    f.u32(at + 16, index === 0 ? 0x200 : 0x400);
    f.u32(at + 20, raw);
    f.u32(at + 36, chars);
  };
  sec(0, '.text', 0x1000, 0x400, 0x60000020);
  sec(1, '.rdata', 0x2000, 0x600, 0x40000040);

  const at = (rva: number) => rva - 0x2000 + 0x600;
  f.u32(at(0x2000), 0x2040);
  f.u32(at(0x2000) + 12, 0x2080);
  f.u32(at(0x2000) + 16, 0x2060);
  f.u64(at(0x2040), 0x20a0);
  f.u64(at(0x2048), (1n << 63n) | 7n);
  f.text(at(0x2080), 'KERNEL32.dll');
  f.text(at(0x20a2), 'ExitProcess');

  f.u32(at(0x2100) + 12, 0x2180);
  f.u32(at(0x2100) + 16, 1);
  f.u32(at(0x2100) + 20, 3);
  f.u32(at(0x2100) + 24, 2);
  f.u32(at(0x2100) + 28, 0x2140);
  f.u32(at(0x2100) + 32, 0x2150);
  f.u32(at(0x2100) + 36, 0x2160);
  f.u32(at(0x2140), 0x1000);
  f.u32(at(0x2144), 0x21a0);
  f.u32(at(0x2148), 0x1010);
  f.u32(at(0x2150), 0x2190);
  f.u32(at(0x2154), 0x2198);
  f.u16(at(0x2160), 0);
  f.u16(at(0x2162), 1);
  f.text(at(0x2180), 'sample.dll');
  f.text(at(0x2190), 'Alpha');
  f.text(at(0x2198), 'Beta');
  f.text(at(0x21a0), 'NTDLL.RtlBeta');

  f.u32(at(0x2200) + 12, 2);
  f.u32(at(0x2200) + 16, 44);
  f.u32(at(0x2200) + 20, 0x2240);
  f.u32(at(0x2200) + 24, at(0x2240));
  f.u32(at(0x2200) + 28 + 12, 16);
  f.raw(at(0x2240), [0x52, 0x53, 0x44, 0x53]);
  f.raw(at(0x2244), [0x78, 0x56, 0x34, 0x12, 0xbc, 0x9a, 0xf0, 0xde, 1, 2, 3, 4, 5, 6, 7, 8]);
  f.u32(at(0x2254), 1);
  f.text(at(0x2258), 'C:\\build\\sample.pdb');

  f.u32(at(0x2300), 1);
  f.u32(at(0x2300) + 4, 0x2340);
  f.u32(at(0x2300) + 16, 0x2350);
  f.text(at(0x2340), 'USER32.dll');
  f.u64(at(0x2350), 0x2370);
  f.text(at(0x2372), 'MessageBoxW');
  return f.bytes;
}

function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find((item) => item.kind === 'rows' && item.title === title);
  if (section?.kind !== 'rows') return {};
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
}

function table(readout: Readout, title: string): string[][] {
  const section = readout.sections.find((item) => item.kind === 'table' && item.title === title);
  return section?.kind === 'table' ? section.rows : [];
}

function error(run: () => unknown): ToolError {
  try {
    run();
  } catch (caught) {
    expect(caught).toBeInstanceOf(ToolError);
    return caught as ToolError;
  }
  throw new Error('expected a ToolError');
}

describe('ELF', () => {
  it('reads a 64-bit position-independent executable', () => {
    const elf = parseElf(buildElf64());
    expect(elf.bits).toBe(64);
    expect(elf.littleEndian).toBe(true);
    expect(elf.machine).toBe(62);
    expect(elf.entry).toBe(0x1040n);
    expect(elf.interpreter).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(elf.needed).toEqual(['libc.so.6', 'libm.so.6']);
    expect(elf.runpath).toBe('$ORIGIN/lib');
    expect(elf.imports).toEqual([{ name: 'puts', binding: 1, type: 2 }]);
    expect(elf.exportCount).toBe(1);
    expect(elf.pie).toBe(true);
    expect(elf.nxStack).toBe(true);
    expect(elf.relro).toBe('full');
    expect(elf.stripped).toBe(true);
    expect(elf.buildId).toBe('deadbeef01020304');
    expect(elf.sections.map((section) => section.name)).toEqual([
      '',
      '.interp',
      '.dynstr',
      '.dynsym',
      '.dynamic',
      '.note.gnu.build-id',
      '.shstrtab',
    ]);
  });

  it('builds a readout with the summary, protections and tables', () => {
    const readout = inspectExecutable(buildElf64());
    expect(readout.summary?.text).toBe(
      s.elfSummary(64, 'Position-independent executable', 'x86-64'),
    );
    expect(rows(readout, s.header)[s.entryPoint]).toBe('0x0000000000001040');
    expect(rows(readout, s.protections)).toMatchObject({
      [s.pie]: s.yes,
      [s.nxStack]: s.yes,
      [s.relro]: 'Full',
      [s.stripped]: s.yes,
    });
    expect(table(readout, s.neededLibraries)).toEqual([['libc.so.6'], ['libm.so.6']]);
    expect(table(readout, s.importedSymbols)).toEqual([['puts', 'Global']]);
    expect(table(readout, s.segments)[1]).toEqual([
      'LOAD',
      '0x0000000000000000',
      '1.16 KB',
      '1.16 KB',
      'R-X',
    ]);
    expect(table(readout, s.sections)[3]).toEqual([
      '.dynamic',
      'DYNAMIC',
      '0x0000000000000230',
      '96 B',
      'AW',
    ]);
  });

  it('reports an executable stack and partial or missing RELRO', () => {
    const lax = parseElf(buildElf64({ flags1: 0, stackFlags: 7 }));
    expect(lax.nxStack).toBe(false);
    expect(lax.relro).toBe('partial');
    // Without DF_1_PIE, a DYN file with an interpreter is still a PIE.
    expect(lax.pie).toBe(true);
    expect(parseElf(buildElf64({ withRelro: false })).relro).toBe('none');
  });

  it('reads a 32-bit big-endian header with no sections', () => {
    const f = new Image(52, false);
    f.raw(0, [0x7f, 0x45, 0x4c, 0x46, 1, 2, 1, 0]);
    f.u16(16, 2);
    f.u16(18, 8);
    f.u32(24, 0x00400100);
    const readout = inspectExecutable(f.bytes);
    expect(readout.summary?.text).toBe(s.elfSummary(32, 'Executable', 'MIPS'));
    expect(rows(readout, s.header)[s.byteOrder]).toBe(s.bigEndian);
    expect(rows(readout, s.header)[s.entryPoint]).toBe('0x00400100');
  });

  it('survives headers that point outside the file', () => {
    const bytes = buildElf64();
    const view = new DataView(bytes.buffer);
    view.setUint16(60, 65535, true); // 65,535 section headers in a 1 KB file
    view.setBigUint64(32, 0xffffffffn, true); // program headers far past the end
    const elf = parseElf(bytes);
    expect(elf.segments).toEqual([]);
    expect(elf.sections.length).toBeLessThan(10);
  });

  it('rejects truncated and malformed ELF headers', () => {
    expect(error(() => parseExecutable(buildElf64().slice(0, 30))).message).toBe(s.truncatedHeader);
    const bad = buildElf64();
    bad[4] = 9;
    expect(error(() => parseExecutable(bad)).message).toBe(s.elfBadClass);
    bad[4] = 2;
    bad[5] = 0;
    expect(error(() => parseExecutable(bad)).message).toBe(s.elfBadData);
  });

  it('names no other product in its copy or keywords', () => {
    expect(JSON.stringify(meta)).not.toMatch(/readelf|dumpbin/i);
  });

  it('takes an extended program header count from sh_info of section 0', () => {
    const bytes = buildElf64();
    const view = new DataView(bytes.buffer);
    view.setUint16(56, 0xffff, true); // PN_XNUM
    view.setUint32(744 + 44, 6, true); // section 0 sh_info: the real count
    view.setUint32(744 + 40, 0, true); // sh_link stays 0, as the ABI requires here
    expect(parseElf(bytes).segments).toHaveLength(6);
  });

  it('reads a Unicode library name and survives a string table offset past the end', () => {
    const bytes = buildElf64();
    bytes.set(new TextEncoder().encode('libé.so\0'), 433);
    const view = new DataView(bytes.buffer);
    view.setBigUint64(560 + 16 + 8, 0xfffffffn, true); // second DT_NEEDED points nowhere
    const elf = parseElf(bytes);
    expect(elf.needed).toEqual(['libé.so']);
  });
});

describe('PE', () => {
  it('reads a 64-bit DLL: header, imports, delay imports, exports and debug record', () => {
    const pe = parsePe(buildPe64());
    expect(pe.plus).toBe(true);
    expect(pe.machine).toBe(0x8664);
    expect(pe.entryPoint).toBe(0x1010);
    expect(pe.imageBase).toBe(0x180000000n);
    expect(pe.imports).toEqual([
      { dll: 'KERNEL32.dll', name: 'ExitProcess', delayed: false },
      { dll: 'KERNEL32.dll', name: s.byOrdinal(7), delayed: false },
      { dll: 'USER32.dll', name: 'MessageBoxW', delayed: true },
    ]);
    expect(pe.exportName).toBe('sample.dll');
    expect(pe.exports).toEqual([
      { ordinal: 1, name: 'Alpha', forwarder: null },
      { ordinal: 2, name: 'Beta', forwarder: 'NTDLL.RtlBeta' },
    ]);
    expect(pe.ordinalOnlyExports).toBe(1);
    expect(pe.pdbPath).toBe('C:\\build\\sample.pdb');
    expect(pe.pdbGuid).toBe('12345678-9ABC-DEF0-0102-030405060708');
    expect(pe.signed).toBe(true);
    expect(pe.dotnet).toBe(false);
    expect(pe.reproducible).toBe(true);
    expect(pe.sections.map((section) => section.name)).toEqual(['.text', '.rdata']);
  });

  it('builds a readout with protections and import and export tables', () => {
    const readout = inspectExecutable(buildPe64());
    expect(readout.summary?.text).toBe(
      s.peSummary('PE32+', 'Library (DLL)', 'x86-64', 'Windows GUI'),
    );
    expect(rows(readout, s.protections)).toMatchObject({
      [s.aslr]: s.yes,
      [s.highEntropy]: s.yes,
      [s.dep]: s.yes,
      [s.cfg]: s.yes,
      [s.signature]: s.signaturePresent,
    });
    expect(rows(readout, s.header)[s.linkedAt]).toBe(s.timestampIsHash('0x5f5e1000'));
    expect(rows(readout, s.header)[s.minimumOs]).toBe('6.1');
    expect(table(readout, s.importedDlls)).toEqual([
      ['KERNEL32.dll', '2'],
      [s.delayLoaded('USER32.dll'), '1'],
    ]);
    expect(table(readout, s.exportsOf('sample.dll'))).toEqual([
      ['1', 'Alpha'],
      ['2', s.forwardedTo('Beta', 'NTDLL.RtlBeta')],
    ]);
    expect(table(readout, s.sections)).toEqual([
      ['.text', '0x00001000', '256 B', '512 B', 'R-X'],
      ['.rdata', '0x00002000', '1 KB', '1 KB', 'R--'],
    ]);
  });

  it('shows the link date when the build is not reproducible', () => {
    const readout = inspectExecutable(buildPe64({ reproducible: false }));
    expect(rows(readout, s.header)[s.linkedAt]).toBe(s.utcDate('2020-09-13 12:26:40'));
  });

  it('stops reading a thunk table that runs to the end of the file', () => {
    const bytes = buildPe64();
    // Fill the rest of .rdata after the ILT with non-zero thunks pointing nowhere.
    const view = new DataView(bytes.buffer);
    for (let at = 0x640; at + 8 <= 0xa00; at += 8) view.setBigUint64(at, 0x7ffffff0n, true);
    const pe = parsePe(bytes);
    expect(pe.imports.length).toBeGreaterThan(2);
    expect(pe.imports.every((item) => typeof item.name === 'string')).toBe(true);
  });

  it('rejects DOS programs, Mach-O files and other data with plain messages', () => {
    const dos = new Uint8Array(128);
    dos.set([0x4d, 0x5a]);
    dos[0x3c] = 0x40;
    expect(error(() => parseExecutable(dos)).message).toBe(s.dosOnly);
    expect(error(() => parseExecutable(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe, 7]))).message).toBe(
      s.machO,
    );
    expect(error(() => parseExecutable(new TextEncoder().encode('héllo 👋'))).message).toBe(
      s.notExecutable,
    );
    expect(error(() => parseExecutable(new Uint8Array())).message).toBe(s.emptyFile);
    const pe = buildPe64();
    pe[0x58] = 0x07;
    expect(error(() => parseExecutable(pe)).message).toBe(s.badOptionalHeader);
  });
});
