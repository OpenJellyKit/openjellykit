import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { parseResourceTable, type ResourceTable } from './arsc';
import {
  attr,
  findAll,
  parseBinaryXml,
  toXmlText,
  type XmlAttribute,
  type XmlElement,
} from './axml';
import { TYPE_REFERENCE } from './res-chunks';
import { s } from './strings';
import {
  SIGNATURE_IDS,
  readDirectory,
  readEntry,
  readSigningBlockIds,
  type ReadRange,
  type ZipEntry,
} from './zip';

export type { ReadRange } from './zip';

export type Component = {
  kind: 'activity' | 'service' | 'receiver' | 'provider';
  name: string;
  exported: string | null;
};

export type ApkReport = {
  packageName: string;
  versionName: string | null;
  versionCode: string | null;
  label: string | null;
  minSdk: number | null;
  targetSdk: number | null;
  maxSdk: number | null;
  compileSdk: number | null;
  debuggable: boolean;
  allowBackup: string | null;
  cleartext: string | null;
  launcher: string | null;
  permissions: string[];
  features: Array<{ name: string; required: boolean }>;
  components: Component[];
  signatures: string[];
  abis: string[];
  dexCount: number;
  entries: ZipEntry[];
  manifestXml: string;
};

const MAX_MANIFEST = 16 * 1024 * 1024;
const MAX_RESOURCES = 96 * 1024 * 1024;
export const MAX_LISTED_ENTRIES = 2000;

/** Permissions Android grants only when the person agrees at run time ("dangerous" protection level). */
const RUNTIME_PERMISSIONS = new Set(
  [
    'ACCEPT_HANDOVER',
    'ACCESS_BACKGROUND_LOCATION',
    'ACCESS_COARSE_LOCATION',
    'ACCESS_FINE_LOCATION',
    'ACCESS_MEDIA_LOCATION',
    'ACTIVITY_RECOGNITION',
    'ADD_VOICEMAIL',
    'ANSWER_PHONE_CALLS',
    'BLUETOOTH_ADVERTISE',
    'BLUETOOTH_CONNECT',
    'BLUETOOTH_SCAN',
    'BODY_SENSORS',
    'BODY_SENSORS_BACKGROUND',
    'CALL_PHONE',
    'CAMERA',
    'GET_ACCOUNTS',
    'NEARBY_WIFI_DEVICES',
    'POST_NOTIFICATIONS',
    'PROCESS_OUTGOING_CALLS',
    'READ_CALENDAR',
    'READ_CALL_LOG',
    'READ_CONTACTS',
    'READ_EXTERNAL_STORAGE',
    'READ_MEDIA_AUDIO',
    'READ_MEDIA_IMAGES',
    'READ_MEDIA_VIDEO',
    'READ_MEDIA_VISUAL_USER_SELECTED',
    'READ_PHONE_NUMBERS',
    'READ_PHONE_STATE',
    'READ_SMS',
    'RECEIVE_MMS',
    'RECEIVE_SMS',
    'RECEIVE_WAP_PUSH',
    'RECORD_AUDIO',
    'SEND_SMS',
    'USE_SIP',
    'UWB_RANGING',
    'WRITE_CALENDAR',
    'WRITE_CALL_LOG',
    'WRITE_CONTACTS',
    'WRITE_EXTERNAL_STORAGE',
  ].map((name) => code`android.permission.${name}`),
);

export function isRuntimePermission(name: string): boolean {
  return RUNTIME_PERMISSIONS.has(name);
}

/** Reads an in-memory archive the same way a file is read in slices. */
export function bytesReader(bytes: Uint8Array): ReadRange {
  return async (offset, length) => bytes.subarray(offset, Math.min(bytes.length, offset + length));
}

function intValue(
  attribute: XmlAttribute | undefined,
  resources: ResourceTable | null,
): number | null {
  if (!attribute) return null;
  const text = resolveText(attribute, resources);
  const value = Number.parseInt(text, 10);
  return Number.isFinite(value) ? value : null;
}

/** An attribute's text, with a reference (@0x7f…) looked up in resources.arsc when possible. */
export function resolveText(attribute: XmlAttribute, resources: ResourceTable | null): string {
  if (attribute.dataType !== TYPE_REFERENCE || !resources) return attribute.value;
  let id = attribute.data;
  for (let hop = 0; hop < 8; hop++) {
    const found = resources.resolve(id);
    if (!found) return attribute.value;
    if (found.dataType !== TYPE_REFERENCE) return found.text;
    id = found.data;
  }
  return attribute.value;
}

function qualify(name: string, packageName: string): string {
  if (name.startsWith('.')) return packageName + name;
  if (!name.includes('.') && name) return `${packageName}.${name}`;
  return name;
}

function isLauncher(element: XmlElement): boolean {
  return findAll(element, 'intent-filter').some(
    (filter) =>
      findAll(filter, 'action').some(
        (action) => attr(action, 'name')?.value === code`android.intent.action.MAIN`,
      ) &&
      findAll(filter, 'category').some(
        (category) => attr(category, 'name')?.value === code`android.intent.category.LAUNCHER`,
      ),
  );
}

export async function inspectApk(read: ReadRange, size: number): Promise<ApkReport> {
  const { entries, directoryOffset } = await readDirectory(read, size);
  const manifestEntry = entries.find((entry) => entry.name === 'AndroidManifest.xml');
  if (!manifestEntry) throw new ToolError(s.noManifest);
  const manifestBytes = await readEntry(read, manifestEntry, MAX_MANIFEST);
  const manifest = parseBinaryXml(manifestBytes);
  if (manifest.name !== 'manifest') throw new ToolError(s.manifestNotBinary);

  const resourcesEntry = entries.find((entry) => entry.name === 'resources.arsc');
  let resources: ResourceTable | null = null;
  if (resourcesEntry && resourcesEntry.size <= MAX_RESOURCES) {
    try {
      resources = parseResourceTable(await readEntry(read, resourcesEntry, MAX_RESOURCES));
    } catch {
      // Labels then show as resource ids; everything else still reads.
      resources = null;
    }
  }

  const packageName = attr(manifest, 'package')?.value ?? '';
  const usesSdk = findAll(manifest, 'uses-sdk')[0];
  const application = findAll(manifest, 'application')[0];
  const text = (element: XmlElement | undefined, name: string) => {
    const found = element ? attr(element, name) : undefined;
    return found ? resolveText(found, resources) : null;
  };

  const components: Component[] = [];
  let launcher: string | null = null;
  if (application) {
    for (const child of application.children) {
      const kind =
        child.name === 'activity' || child.name === 'activity-alias'
          ? 'activity'
          : child.name === 'service' || child.name === 'receiver' || child.name === 'provider'
            ? child.name
            : null;
      if (!kind) continue;
      const name = qualify(attr(child, 'name')?.value ?? '', packageName);
      components.push({ kind, name, exported: attr(child, 'exported')?.value ?? null });
      if (kind === 'activity' && !launcher && isLauncher(child)) launcher = name;
    }
  }

  const permissions = [
    ...new Set(
      [...findAll(manifest, 'uses-permission'), ...findAll(manifest, 'uses-permission-sdk-23')]
        .map((element) => attr(element, 'name')?.value ?? '')
        .filter(Boolean),
    ),
  ];
  const features = findAll(manifest, 'uses-feature')
    .map((element) => ({
      name: attr(element, 'name')?.value ?? attr(element, 'glEsVersion')?.value ?? '',
      required: attr(element, 'required')?.value !== 'false',
    }))
    .filter((feature) => feature.name);

  const signatures: string[] = [];
  if (entries.some((entry) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(entry.name)))
    signatures.push('v1');
  const ids = await readSigningBlockIds(read, directoryOffset);
  if (ids?.includes(SIGNATURE_IDS.v2)) signatures.push('v2');
  if (ids?.includes(SIGNATURE_IDS.v3)) signatures.push('v3');
  if (ids?.includes(SIGNATURE_IDS.v31)) signatures.push('v3.1');

  const abis = [
    ...new Set(
      entries
        .map((entry) => /^lib\/([^/]+)\/[^/]+\.so$/.exec(entry.name)?.[1])
        .filter((abi): abi is string => Boolean(abi)),
    ),
  ].sort();

  return {
    packageName,
    versionName: text(manifest, 'versionName'),
    versionCode: text(manifest, 'versionCode'),
    label: text(application, 'label'),
    minSdk: usesSdk ? intValue(attr(usesSdk, 'minSdkVersion'), resources) : null,
    targetSdk: usesSdk ? intValue(attr(usesSdk, 'targetSdkVersion'), resources) : null,
    maxSdk: usesSdk ? intValue(attr(usesSdk, 'maxSdkVersion'), resources) : null,
    compileSdk: intValue(attr(manifest, 'compileSdkVersion'), resources),
    debuggable: text(application, 'debuggable') === 'true',
    allowBackup: text(application, 'allowBackup'),
    cleartext: text(application, 'usesCleartextTraffic'),
    launcher,
    permissions,
    features,
    components,
    signatures,
    abis,
    dexCount: entries.filter((entry) => /^classes\d*\.dex$/.test(entry.name)).length,
    entries,
    manifestXml: toXmlText(manifest, (attribute) => resolveText(attribute, resources)),
  };
}

function sdk(level: number | null): string {
  return level === null ? s.notStated : s.sdkLevel(level);
}

export function apkReadout(report: ApkReport): Readout {
  const version = report.versionName ?? report.versionCode ?? s.notStated;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.version,
          value: version,
          hint: report.versionCode ? s.versionCode(report.versionCode) : undefined,
        },
        // When uses-sdk is missing Android treats the minimum as 1.
        { label: s.minSdk, value: sdk(report.minSdk ?? 1) },
        { label: s.targetSdk, value: sdk(report.targetSdk ?? report.minSdk) },
      ],
    },
  ];

  const app: ReadoutRow[] = [
    { label: s.packageName, value: report.packageName, mono: true, copy: true },
  ];
  if (report.label) app.push({ label: s.appName, value: report.label });
  if (report.versionName) app.push({ label: s.versionName, value: report.versionName, mono: true });
  if (report.versionCode)
    app.push({ label: s.versionCodeLabel, value: report.versionCode, mono: true });
  if (report.maxSdk !== null) app.push({ label: s.maxSdk, value: sdk(report.maxSdk) });
  if (report.compileSdk !== null) app.push({ label: s.compileSdk, value: sdk(report.compileSdk) });
  if (report.launcher) app.push({ label: s.launcher, value: report.launcher, mono: true });
  app.push({
    label: s.signing,
    value: report.signatures.length > 0 ? s.schemes(report.signatures) : s.unsigned,
    tone: report.signatures.length > 0 ? 'neutral' : 'warn',
    hint: report.signatures.length > 0 ? s.signingHint : undefined,
  });
  app.push({ label: s.abis, value: report.abis.length > 0 ? report.abis.join(', ') : s.noNative });
  app.push({ label: s.dexFiles, value: formatNumber(report.dexCount, 0) });
  if (report.debuggable)
    app.push({ label: s.debuggable, value: s.yes, tone: 'warn', hint: s.debuggableHint });
  if (report.allowBackup !== null)
    app.push({ label: s.allowBackup, value: report.allowBackup === 'false' ? s.no : s.yes });
  if (report.cleartext !== null)
    app.push({
      label: s.cleartext,
      value: report.cleartext === 'true' ? s.yes : s.no,
      tone: report.cleartext === 'true' ? 'warn' : 'neutral',
    });
  sections.push({ kind: 'rows', title: s.app, rows: app });

  if (report.permissions.length > 0) {
    sections.push({
      kind: 'table',
      title: s.permissions,
      columns: [s.permission, s.grant],
      rows: report.permissions.map((name) => [
        name,
        isRuntimePermission(name) ? s.runtime : s.installTime,
      ]),
    });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.noPermissions });
  }

  if (report.features.length > 0) {
    sections.push({
      kind: 'table',
      title: s.features,
      columns: [s.feature, s.required],
      rows: report.features.map((feature) => [feature.name, feature.required ? s.yes : s.no]),
    });
  }

  if (report.components.length > 0) {
    sections.push({
      kind: 'table',
      title: s.components,
      columns: [s.componentType, s.name, s.exported],
      rows: report.components.map((component) => [
        s.componentKind(component.kind),
        component.name,
        component.exported === null ? '–' : component.exported === 'true' ? s.yes : s.no,
      ]),
    });
  }

  sections.push({ kind: 'code', title: s.manifest, text: report.manifestXml });

  const listed = report.entries.slice(0, MAX_LISTED_ENTRIES);
  sections.push({
    kind: 'table',
    title: s.fileList(report.entries.length),
    columns: [s.path, s.size, s.compressed],
    rows: listed.map((entry) => [
      entry.name,
      formatBytes(entry.size),
      entry.method === 0 ? s.stored : formatBytes(entry.compressedSize),
    ]),
    numeric: [1, 2],
  });
  if (report.entries.length > listed.length)
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.moreEntries(report.entries.length - listed.length),
    });

  return {
    summary: { tone: 'ok', text: s.summary(report.label ?? report.packageName, version) },
    sections,
  };
}
