import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { parseResourceTable } from './arsc';
import { parseBinaryXml } from './axml';
import { apkReadout, bytesReader, inspectApk, isRuntimePermission } from './logic';
import { s } from './strings';

// ---------------------------------------------------------------------------
// Independent encoders for Android's binary XML and resource table, written
// from the format description, so the decoders are checked against files
// built another way.
// ---------------------------------------------------------------------------

class Out {
  private parts: number[] = [];
  get length() {
    return this.parts.length;
  }
  u8(value: number) {
    this.parts.push(value & 0xff);
  }
  u16(value: number) {
    this.u8(value);
    this.u8(value >>> 8);
  }
  u32(value: number) {
    this.u16(value & 0xffff);
    this.u16(value >>> 16);
  }
  u64(value: number) {
    this.u32(value);
    this.u32(Math.floor(value / 2 ** 32));
  }
  bytes(values: ArrayLike<number>) {
    for (let index = 0; index < values.length; index++) this.u8(values[index] as number);
  }
  pad4() {
    while (this.parts.length % 4) this.u8(0);
  }
  set32(at: number, value: number) {
    for (let index = 0; index < 4; index++) this.parts[at + index] = (value >>> (index * 8)) & 0xff;
  }
  done() {
    return new Uint8Array(this.parts);
  }
}

function stringPool(strings: string[], utf8 = false): Uint8Array {
  const data = new Out();
  const offsets: number[] = [];
  for (const text of strings) {
    offsets.push(data.length);
    if (utf8) {
      const bytes = new TextEncoder().encode(text);
      data.u8([...text].length);
      data.u8(bytes.length);
      data.bytes(bytes);
      data.u8(0);
    } else {
      data.u16(text.length);
      for (let index = 0; index < text.length; index++) data.u16(text.charCodeAt(index));
      data.u16(0);
    }
  }
  data.pad4();
  const body = data.done();
  const out = new Out();
  out.u16(0x0001);
  out.u16(28);
  out.u32(28 + offsets.length * 4 + body.length);
  out.u32(strings.length);
  out.u32(0);
  out.u32(utf8 ? 0x100 : 0);
  out.u32(28 + offsets.length * 4);
  out.u32(0);
  for (const offset of offsets) out.u32(offset);
  out.bytes(body);
  return out.done();
}

type A =
  | { name: string; ns?: false; str: string }
  | { name: string; ns?: false; type: number; data: number };
type El = { name: string; attrs?: A[]; children?: El[] };

const ANDROID = 'http://schemas.android.com/apk/res/android';
const ATTR_IDS: Record<string, number> = {
  label: 0x01010001,
  name: 0x01010003,
  debuggable: 0x0101000f,
  exported: 0x01010010,
  minSdkVersion: 0x0101020c,
  versionCode: 0x0101021b,
  versionName: 0x0101021c,
  targetSdkVersion: 0x01010270,
  required: 0x0101028e,
  usesCleartextTraffic: 0x010104ec,
  compileSdkVersion: 0x01010572,
};

/** Compiled XML for a tree; attributes are in the android namespace unless `ns: false`. */
function binaryXml(root: El, { utf8 = false, stripNames = false } = {}): Uint8Array {
  const attrNames = Object.keys(ATTR_IDS);
  const strings = attrNames.map((name) => (stripNames ? '' : name));
  const index = (text: string) => {
    let at = strings.indexOf(text, attrNames.length);
    if (at < 0) {
      strings.push(text);
      at = strings.length - 1;
    }
    return at;
  };
  const nsUri = index(ANDROID);
  const nsPrefix = index('android');
  const body = new Out();
  const startNs = () => {
    body.u16(0x0100);
    body.u16(16);
    body.u32(24);
    body.u32(1);
    body.u32(0xffffffff);
    body.u32(nsPrefix);
    body.u32(nsUri);
  };
  startNs();
  const walk = (el: El) => {
    const attrs = el.attrs ?? [];
    body.u16(0x0102);
    body.u16(16);
    body.u32(36 + attrs.length * 20);
    body.u32(1);
    body.u32(0xffffffff);
    body.u32(0xffffffff);
    body.u32(index(el.name));
    body.u16(20);
    body.u16(20);
    body.u16(attrs.length);
    body.u16(0);
    body.u16(0);
    body.u16(0);
    for (const a of attrs) {
      const inAndroid = a.ns !== false;
      body.u32(inAndroid ? nsUri : 0xffffffff);
      body.u32(inAndroid ? attrNames.indexOf(a.name) : index(a.name));
      if ('str' in a) {
        const at = index(a.str);
        body.u32(at);
        body.u16(8);
        body.u8(0);
        body.u8(0x03);
        body.u32(at);
      } else {
        body.u32(0xffffffff);
        body.u16(8);
        body.u8(0);
        body.u8(a.type);
        body.u32(a.data);
      }
    }
    for (const child of el.children ?? []) walk(child);
    body.u16(0x0103);
    body.u16(16);
    body.u32(24);
    body.u32(1);
    body.u32(0xffffffff);
    body.u32(0xffffffff);
    body.u32(index(el.name));
  };
  walk(root);
  const tree = body.done();
  const pool = stringPool(strings, utf8);
  const map = new Out();
  map.u16(0x0180);
  map.u16(8);
  map.u32(8 + attrNames.length * 4);
  for (const name of attrNames) map.u32(ATTR_IDS[name] as number);
  const mapBytes = map.done();
  const out = new Out();
  out.u16(0x0003);
  out.u16(8);
  out.u32(8 + pool.length + mapBytes.length + tree.length);
  out.bytes(pool);
  out.bytes(mapBytes);
  out.bytes(tree);
  return out.done();
}

const INT = 0x10;
const BOOL = 0x12;
const REF = 0x01;

function typeChunk(language: string, entries: Array<[number, number]>): Uint8Array {
  const out = new Out();
  const headerSize = 20 + 64;
  out.u16(0x0201);
  out.u16(headerSize);
  out.u32(headerSize + entries.length * 4 + entries.length * 16);
  out.u8(1);
  out.u8(0);
  out.u16(0);
  out.u32(entries.length);
  out.u32(headerSize + entries.length * 4);
  out.u32(64);
  const config = new Uint8Array(60);
  config.set(new TextEncoder().encode(language), 4);
  out.bytes(config);
  entries.forEach((_, i) => out.u32(i * 16));
  entries.forEach(([type, data], i) => {
    out.u16(8);
    out.u16(0);
    out.u32(i);
    out.u16(8);
    out.u8(0);
    out.u8(type);
    out.u32(data);
  });
  return out.done();
}

function resourceTable(): Uint8Array {
  const pool = stringPool(['My App', 'Mon App']);
  // The French configuration comes first, so the default one must be preferred, not merely first.
  const french = typeChunk('fr', [[0x03, 1]]);
  const plain = typeChunk('', [
    [0x03, 0],
    [REF, 0x7f010000],
  ]);
  const pkg = new Out();
  pkg.u16(0x0200);
  pkg.u16(288);
  pkg.u32(288 + french.length + plain.length);
  pkg.u32(0x7f);
  pkg.bytes(new Uint8Array(288 - 12));
  pkg.bytes(french);
  pkg.bytes(plain);
  const pkgBytes = pkg.done();
  const out = new Out();
  out.u16(0x0002);
  out.u16(12);
  out.u32(12 + pool.length + pkgBytes.length);
  out.u32(1);
  out.bytes(pool);
  out.bytes(pkgBytes);
  return out.done();
}

const MANIFEST: El = {
  name: 'manifest',
  attrs: [
    { name: 'versionCode', type: INT, data: 42 },
    { name: 'versionName', str: '1.2.3' },
    { name: 'compileSdkVersion', type: INT, data: 34 },
    { name: 'package', ns: false, str: 'com.example.notes' },
  ],
  children: [
    {
      name: 'uses-sdk',
      attrs: [
        { name: 'minSdkVersion', type: INT, data: 21 },
        { name: 'targetSdkVersion', type: INT, data: 34 },
      ],
    },
    { name: 'uses-permission', attrs: [{ name: 'name', str: 'android.permission.INTERNET' }] },
    { name: 'uses-permission', attrs: [{ name: 'name', str: 'android.permission.CAMERA' }] },
    { name: 'uses-permission', attrs: [{ name: 'name', str: 'android.permission.CAMERA' }] },
    {
      name: 'uses-feature',
      attrs: [
        { name: 'name', str: 'android.hardware.camera' },
        { name: 'required', type: BOOL, data: 0 },
      ],
    },
    {
      name: 'application',
      attrs: [
        { name: 'label', type: REF, data: 0x7f010001 },
        { name: 'debuggable', type: BOOL, data: 0xffffffff },
        { name: 'usesCleartextTraffic', type: BOOL, data: 0 },
      ],
      children: [
        {
          name: 'activity',
          attrs: [
            { name: 'name', str: '.MainActivity' },
            { name: 'exported', type: BOOL, data: 0xffffffff },
          ],
          children: [
            {
              name: 'intent-filter',
              children: [
                { name: 'action', attrs: [{ name: 'name', str: 'android.intent.action.MAIN' }] },
                {
                  name: 'category',
                  attrs: [{ name: 'name', str: 'android.intent.category.LAUNCHER' }],
                },
              ],
            },
          ],
        },
        {
          name: 'service',
          attrs: [
            { name: 'name', str: 'com.example.notes.SyncService' },
            { name: 'exported', type: BOOL, data: 0 },
          ],
        },
      ],
    },
  ],
};

/** Puts an APK Signing Block with the given ids between the entries and the central directory. */
function withSigningBlock(zip: Uint8Array, ids: number[]): Uint8Array {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = zip.length - 22;
  while (view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  const dirOffset = view.getUint32(eocd + 16, true);
  const pairs = new Out();
  for (const id of ids) {
    pairs.u64(8);
    pairs.u32(id);
    pairs.u32(0);
  }
  const pairBytes = pairs.done();
  const size = pairBytes.length + 8 + 16;
  const block = new Out();
  block.u64(size);
  block.bytes(pairBytes);
  block.u64(size);
  block.bytes(new TextEncoder().encode('APK Sig Block 42'));
  const blockBytes = block.done();
  const out = new Uint8Array(zip.length + blockBytes.length);
  out.set(zip.subarray(0, dirOffset));
  out.set(blockBytes, dirOffset);
  out.set(zip.subarray(dirOffset), dirOffset + blockBytes.length);
  new DataView(out.buffer).setUint32(
    eocd + blockBytes.length + 16,
    dirOffset + blockBytes.length,
    true,
  );
  return out;
}

function buildApk(manifest = binaryXml(MANIFEST), extra: Record<string, Uint8Array> = {}) {
  return zipSync({
    'AndroidManifest.xml': manifest,
    'resources.arsc': [resourceTable(), { level: 0 }],
    'classes.dex': new Uint8Array([0x64, 0x65, 0x78]),
    'classes2.dex': new Uint8Array([0x64, 0x65, 0x78]),
    'lib/arm64-v8a/libnotes.so': new Uint8Array(10),
    'lib/x86_64/libnotes.so': new Uint8Array(10),
    'META-INF/CERT.RSA': new Uint8Array(4),
    'res/drawable/ícone 🎨.png': new Uint8Array(100).fill(1),
    ...extra,
  });
}

async function inspect(bytes: Uint8Array) {
  return inspectApk(bytesReader(bytes), bytes.length);
}

async function failure(bytes: Uint8Array): Promise<ToolError> {
  const error = await inspect(bytes).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ToolError);
  return error as ToolError;
}

describe('binary XML', () => {
  it('decodes elements, namespaces and typed values from UTF-16 and UTF-8 pools', () => {
    for (const utf8 of [false, true]) {
      const root = parseBinaryXml(binaryXml(MANIFEST, { utf8 }));
      expect(root.name).toBe('manifest');
      expect(root.attributes.map((a) => [a.prefix, a.name, a.value])).toEqual([
        ['android', 'versionCode', '42'],
        ['android', 'versionName', '1.2.3'],
        ['android', 'compileSdkVersion', '34'],
        ['', 'package', 'com.example.notes'],
      ]);
      expect(root.children.map((child) => child.name)).toEqual([
        'uses-sdk',
        'uses-permission',
        'uses-permission',
        'uses-permission',
        'uses-feature',
        'application',
      ]);
    }
  });

  it('names attributes from the resource map when an obfuscator removed their names', () => {
    const root = parseBinaryXml(binaryXml(MANIFEST, { stripNames: true }));
    expect(root.attributes.map((a) => a.name)).toEqual([
      'versionCode',
      'versionName',
      'compileSdkVersion',
      'package',
    ]);
  });

  it('refuses text XML and empty or hostile documents', () => {
    expect(() => parseBinaryXml(new TextEncoder().encode('<manifest/>'))).toThrow(
      s.manifestNotBinary,
    );
    const empty = new Uint8Array([3, 0, 8, 0, 8, 0, 0, 0]);
    expect(() => parseBinaryXml(empty)).toThrow(s.manifestEmpty);
    let deep: El = { name: 'leaf' };
    for (let level = 0; level < 600; level++) deep = { name: 'n', children: [deep] };
    expect(() => parseBinaryXml(binaryXml(deep))).toThrow(s.manifestTooLarge);
  });
});

describe('resource table', () => {
  it('resolves strings from the default configuration and follows references', () => {
    const table = parseResourceTable(resourceTable());
    expect(table?.resolve(0x7f010000)?.text).toBe('My App');
    expect(table?.resolve(0x7f010001)).toMatchObject({ dataType: REF, data: 0x7f010000 });
    expect(table?.resolve(0x7f020000)).toBeNull();
    expect(parseResourceTable(new Uint8Array(4))).toBeNull();
  });
});

describe('inspectApk', () => {
  it('reads the manifest, resources, signatures and file list', async () => {
    const report = await inspect(withSigningBlock(buildApk(), [0x7109871a, 0xf05368c0]));
    expect(report).toMatchObject({
      packageName: 'com.example.notes',
      versionName: '1.2.3',
      versionCode: '42',
      label: 'My App',
      minSdk: 21,
      targetSdk: 34,
      maxSdk: null,
      compileSdk: 34,
      debuggable: true,
      cleartext: 'false',
      launcher: 'com.example.notes.MainActivity',
      permissions: ['android.permission.INTERNET', 'android.permission.CAMERA'],
      features: [{ name: 'android.hardware.camera', required: false }],
      signatures: ['v1', 'v2', 'v3'],
      abis: ['arm64-v8a', 'x86_64'],
      dexCount: 2,
    });
    expect(report.components).toEqual([
      { kind: 'activity', name: 'com.example.notes.MainActivity', exported: 'true' },
      { kind: 'service', name: 'com.example.notes.SyncService', exported: 'false' },
    ]);
    expect(report.entries.map((entry) => entry.name)).toContain('res/drawable/ícone 🎨.png');
    expect(report.entries.find((entry) => entry.name === 'resources.arsc')?.method).toBe(0);
    expect(report.manifestXml).toContain('android:label="My App"');
    expect(report.manifestXml).toContain('package="com.example.notes"');
    expect(report.manifestXml.split('\n')[1]).toBe(
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android" android:versionCode="42" android:versionName="1.2.3" android:compileSdkVersion="34" package="com.example.notes">',
    );
  });

  it('builds a readout that marks runtime permissions and debug builds', async () => {
    const readout = apkReadout(await inspect(buildApk()));
    expect(readout.summary?.text).toBe(s.summary('My App', '1.2.3'));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '1.2.3',
      'Android 5.0 (API 21)',
      'Android 14 (API 34)',
    ]);
    const permissions = readout.sections.find(
      (section) => section.kind === 'table' && section.title === s.permissions,
    );
    expect(permissions?.kind === 'table' && permissions.rows).toEqual([
      ['android.permission.INTERNET', s.installTime],
      ['android.permission.CAMERA', s.runtime],
    ]);
    const app = readout.sections.find((section) => section.kind === 'rows');
    const rows = app?.kind === 'rows' ? app.rows : [];
    expect(rows.find((row) => row.label === s.debuggable)?.tone).toBe('warn');
    expect(rows.find((row) => row.label === s.signing)?.value).toBe('v1');
  });

  it('says an archive without a signature cannot be installed', async () => {
    const zip = zipSync({ 'AndroidManifest.xml': binaryXml(MANIFEST) });
    const readout = apkReadout(await inspect(zip));
    const app = readout.sections.find((section) => section.kind === 'rows');
    expect(app?.kind === 'rows' && app.rows.find((row) => row.label === s.signing)?.value).toBe(
      s.unsigned,
    );
    // Without resources.arsc the label stays the reference it is.
    expect((await inspect(zip)).label).toBe('@0x7f010001');
  });

  it('rejects files that are not APKs, each with its reason', async () => {
    expect((await failure(new TextEncoder().encode('just some text, not a zip'))).message).toBe(
      s.notZip,
    );
    expect((await failure(zipSync({ 'readme.txt': new Uint8Array(3) }))).message).toBe(
      s.noManifest,
    );
    expect(
      (await failure(zipSync({ 'AndroidManifest.xml': new TextEncoder().encode('<manifest/>') })))
        .message,
    ).toBe(s.manifestNotBinary);
    expect((await failure(new Uint8Array())).message).toBe(s.notZip);
  });

  it('refuses to expand a manifest that inflates past 16 MB', async () => {
    const bomb = zipSync({ 'AndroidManifest.xml': new Uint8Array(17 * 1024 * 1024) });
    expect((await failure(bomb)).message).toBe(s.entryTooLarge('AndroidManifest.xml'));
  });

  it('reports a damaged entry instead of failing as a bug', async () => {
    const apk = buildApk();
    // Corrupt the compressed manifest data just after its local header.
    const nameLength = new DataView(apk.buffer).getUint16(26, true);
    apk.fill(0xff, 30 + nameLength, 30 + nameLength + 20);
    expect((await failure(apk)).message).toBe(s.badEntry('AndroidManifest.xml'));
  });
});

describe('review probes', () => {
  it('does not read a huge span when the directory lies about a compressed size', async () => {
    const apk = buildApk();
    const view = new DataView(apk.buffer, apk.byteOffset, apk.byteLength);
    const name = new TextEncoder().encode('AndroidManifest.xml');
    let patched = false;
    for (let at = 0; at + 46 + name.length <= apk.length; at++) {
      if (view.getUint32(at, true) !== 0x02014b50) continue;
      const found = apk.subarray(at + 46, at + 46 + name.length);
      if (found.every((byte, index) => byte === name[index])) {
        view.setUint32(at + 20, 0xfffffff0, true);
        patched = true;
        break;
      }
    }
    expect(patched).toBe(true);
    let largest = 0;
    const reader = bytesReader(apk);
    const error = await inspectApk(async (offset, length) => {
      largest = Math.max(largest, length);
      return reader(offset, length);
    }, apk.length).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(s.badEntry('AndroidManifest.xml'));
    expect(largest).toBeLessThan(1024 * 1024);
  });

  it('decodes a manifest whose strings are Unicode', async () => {
    const apk = buildApk();
    const report = await inspect(apk);
    expect(report.entries.some((entry) => entry.name === 'res/drawable/ícone 🎨.png')).toBe(true);
  });

  it('ignores malformed APK Signing Blocks with blockSize < 24 or oversized 64-bit sizes', async () => {
    const patchFooterSize = (apk: Uint8Array, lo: number, hi: number): Uint8Array => {
      const signed = withSigningBlock(apk, [0x7109871a]);
      const dv = new DataView(signed.buffer, signed.byteOffset, signed.byteLength);
      let eocd = signed.length - 22;
      while (dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
      const dirOffset = dv.getUint32(eocd + 16, true);
      dv.setUint32(dirOffset - 24, lo, true);
      dv.setUint32(dirOffset - 20, hi, true);
      return signed;
    };

    // blockSize = 16 (< 24): must not pass negative length to read() and still inspect APK cleanly.
    const smallBlock = patchFooterSize(buildApk(), 16, 0);
    const reader = bytesReader(smallBlock);
    let sawNegative = false;
    const reportSmall = await inspectApk(async (offset, length) => {
      if (length < 0) sawNegative = true;
      return reader(offset, length);
    }, smallBlock.length);
    expect(sawNegative).toBe(false);
    expect(reportSmall.signatures).toEqual(['v1']);

    // Footer blockSize > Number.MAX_SAFE_INTEGER (0xffffffffffffffff): returns [] instead of throwing s.notZip.
    const hugeFooter = patchFooterSize(buildApk(), 0xffffffff, 0xffffffff);
    const reportHugeFooter = await inspect(hugeFooter);
    expect(reportHugeFooter.signatures).toEqual(['v1']);

    // Oversized pair length inside a valid-sized signing block: stops cleanly instead of throwing.
    const hugePair = withSigningBlock(buildApk(), [0x7109871a]);
    const dv = new DataView(hugePair.buffer, hugePair.byteOffset, hugePair.byteLength);
    let eocd = hugePair.length - 22;
    while (dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
    const dirOffset = dv.getUint32(eocd + 16, true);
    const blockSize = Number(dv.getBigUint64(dirOffset - 24, true));
    const pairStart = dirOffset - blockSize;
    dv.setUint32(pairStart, 0xffffffff, true);
    dv.setUint32(pairStart + 4, 0xffffffff, true);
    const reportHugePair = await inspect(hugePair);
    expect(reportHugePair.signatures).toEqual(['v1']);
  });
});

describe('isRuntimePermission', () => {
  it('knows the permissions Android asks about at run time', () => {
    expect(isRuntimePermission('android.permission.RECORD_AUDIO')).toBe(true);
    expect(isRuntimePermission('android.permission.INTERNET')).toBe(false);
    expect(isRuntimePermission('__proto__')).toBe(false);
  });
});
