import {
  Chunks,
  RES_STRING_POOL,
  RES_TABLE,
  RES_TABLE_PACKAGE,
  RES_TABLE_TYPE,
  StringPool,
  TYPE_REFERENCE,
  TYPE_STRING,
  formatValue,
} from './res-chunks';

/**
 * Just enough of resources.arsc to answer "what does @0x7f… say": simple
 * values of every resource, taken from the default configuration when there
 * is one (no language, density or other qualifier), else from the first
 * configuration that defines it.
 */
export type ResourceTable = {
  resolve(id: number): { dataType: number; data: number; text: string } | null;
};

const FLAG_SPARSE = 0x01;
const FLAG_OFFSET16 = 0x02;
const ENTRY_COMPLEX = 0x0001;
const ENTRY_COMPACT = 0x0008;
const NO_ENTRY_32 = 0xffffffff;
const NO_ENTRY_16 = 0xffff;
const MAX_ENTRIES = 1_000_000;

type Value = { dataType: number; data: number; isDefault: boolean };

export function parseResourceTable(bytes: Uint8Array): ResourceTable | null {
  const c = new Chunks(bytes);
  const top = c.header(0);
  if (top.type !== RES_TABLE || top.headerSize < 12) return null;
  const end = Math.min(top.size || c.length, c.length);
  let globalStrings: StringPool | null = null;
  const values = new Map<number, Value>();

  let at = top.headerSize;
  while (at + 8 <= end) {
    const chunk = c.header(at);
    if (chunk.size < 8 || at + chunk.size > end) break;
    if (chunk.type === RES_STRING_POOL && !globalStrings) globalStrings = new StringPool(c, at);
    if (chunk.type === RES_TABLE_PACKAGE)
      readPackage(c, at, chunk.headerSize, at + chunk.size, values);
    at += chunk.size;
  }

  const strings = globalStrings;
  return {
    resolve(id) {
      const value = values.get(id >>> 0);
      if (!value) return null;
      return {
        dataType: value.dataType,
        data: value.data,
        text: formatValue(value.dataType, value.data, strings, null),
      };
    },
  };
}

function readPackage(
  c: Chunks,
  start: number,
  headerSize: number,
  end: number,
  values: Map<number, Value>,
): void {
  const packageId = c.u32(start + 8) & 0xff;
  let at = start + headerSize;
  while (at + 8 <= end) {
    const chunk = c.header(at);
    if (chunk.size < 8 || at + chunk.size > end) break;
    if (chunk.type === RES_TABLE_TYPE) readType(c, at, chunk.headerSize, packageId, values);
    at += chunk.size;
  }
}

function readType(
  c: Chunks,
  at: number,
  headerSize: number,
  packageId: number,
  values: Map<number, Value>,
): void {
  const typeId = c.u8(at + 8);
  const flags = c.u8(at + 9);
  const entryCount = Math.min(c.u32(at + 12), MAX_ENTRIES);
  const entriesStart = at + c.u32(at + 16);
  const config = at + 20;
  const configSize = c.u32(config);
  let isDefault = true;
  for (let p = config + 4; p < config + configSize && p < at + headerSize; p++) {
    if (c.u8(p) !== 0) {
      isDefault = false;
      break;
    }
  }

  const offsets = at + headerSize;
  const visit = (index: number, offset: number) => {
    const entry = entriesStart + offset;
    if (!c.has(entry, 8)) return;
    const entryFlags = c.u16(entry + 2);
    let dataType: number;
    let data: number;
    if (entryFlags & ENTRY_COMPACT) {
      dataType = entryFlags >> 8;
      data = c.u32(entry + 4);
    } else {
      if (entryFlags & ENTRY_COMPLEX) return;
      const size = c.u16(entry);
      dataType = c.u8(entry + size + 3);
      data = c.u32(entry + size + 4);
    }
    if (dataType !== TYPE_STRING && dataType !== TYPE_REFERENCE && dataType < 0x10) return;
    const id = ((packageId << 24) | (typeId << 16) | index) >>> 0;
    const existing = values.get(id);
    if (existing?.isDefault || (existing && !isDefault)) return;
    values.set(id, { dataType, data, isDefault });
  };

  if (flags & FLAG_SPARSE) {
    for (let index = 0; index < entryCount; index++) {
      const p = offsets + index * 4;
      if (!c.has(p, 4)) break;
      visit(c.u16(p), c.u16(p + 2) * 4);
    }
  } else if (flags & FLAG_OFFSET16) {
    for (let index = 0; index < entryCount; index++) {
      const p = offsets + index * 2;
      if (!c.has(p, 2)) break;
      const offset = c.u16(p);
      if (offset !== NO_ENTRY_16) visit(index, offset * 4);
    }
  } else {
    for (let index = 0; index < entryCount; index++) {
      const p = offsets + index * 4;
      if (!c.has(p, 4)) break;
      const offset = c.u32(p);
      if (offset !== NO_ENTRY_32) visit(index, offset);
    }
  }
}
