import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** API level to the Android release that introduced it. */
const ANDROID_RELEASES: Record<number, string> = {
  1: '1.0',
  2: '1.1',
  3: '1.5',
  4: '1.6',
  5: '2.0',
  6: '2.0.1',
  7: '2.1',
  8: '2.2',
  9: '2.3',
  10: '2.3.3',
  11: '3.0',
  12: '3.1',
  13: '3.2',
  14: '4.0',
  15: '4.0.3',
  16: '4.1',
  17: '4.2',
  18: '4.3',
  19: '4.4',
  20: '4.4W',
  21: '5.0',
  22: '5.1',
  23: '6.0',
  24: '7.0',
  25: '7.1',
  26: '8.0',
  27: '8.1',
  28: '9',
  29: '10',
  30: '11',
  31: '12',
  32: '12L',
  33: '13',
  34: '14',
  35: '15',
  36: '16',
};

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/apk-inspector', {
  dropTitle: 'Drop an Android .apk file',
  dropHint: 'Only its file list and manifest are read, on this device. The app is never installed.',
  resultTitle: 'App package',
  emptyHint: 'Choose an .apk to see its package name, version, SDK levels, permissions and files.',

  notZip: 'This is not an APK: Android packages are ZIP archives, and this file is not one.',
  tooManyEntries: 'This archive lists more files than this tool reads (500,000).',
  noManifest:
    'This archive has no AndroidManifest.xml, so it is not an installable APK. App bundles (.aab), .xapk and .apks files hold their manifests elsewhere.',
  manifestNotBinary:
    'The AndroidManifest.xml in this archive is not compiled Android XML, so it is not an installable APK.',
  manifestEmpty: 'The AndroidManifest.xml in this archive has no elements.',
  manifestTooLarge:
    'The AndroidManifest.xml in this archive is nested or sized beyond any real app.',
  entryTooLarge: (name: string) => `${name} is larger than this tool will expand.`,
  badEntry: (name: string) => `${name} in this archive is damaged and cannot be read.`,
  unsupportedMethod: (name: string) =>
    `${name} is compressed with a method other than Deflate, which Android does not use.`,

  version: 'Version',
  versionCode: (code: string) => `Version code ${code}`,
  minSdk: 'Minimum Android',
  targetSdk: 'Targets',
  maxSdk: 'Maximum Android',
  compileSdk: 'Compiled against',
  sdkLevel: (level: number) =>
    ANDROID_RELEASES[level]
      ? `Android ${ANDROID_RELEASES[level]} (API ${level})`
      : `API level ${level}`,
  notStated: 'Not stated',
  app: 'App',
  packageName: 'Package name',
  appName: 'App name',
  versionName: 'Version name',
  versionCodeLabel: 'Version code',
  launcher: 'Launcher activity',
  signing: 'Signature schemes',
  schemes: (schemes: string[]) => schemes.join(', '),
  signingHint: 'Present in the file; certificates are not verified here.',
  unsigned: 'None found: Android will refuse to install it',
  abis: 'Native code',
  noNative: 'None (runs on any processor)',
  dexFiles: 'DEX files',
  debuggable: 'Debuggable',
  debuggableHint: 'A debug build: anyone with the device can attach a debugger.',
  allowBackup: 'Allows backup',
  cleartext: 'Allows unencrypted HTTP',
  yes: 'Yes',
  no: 'No',

  permissions: 'Permissions',
  permission: 'Permission',
  grant: 'Granted',
  runtime: 'When the person agrees',
  installTime: 'At install',
  noPermissions: 'This app requests no permissions.',
  features: 'Hardware and software features',
  feature: 'Feature',
  required: 'Required',
  components: 'Components',
  componentType: 'Type',
  name: 'Name',
  exported: 'Exported',
  componentKind: (kind: 'activity' | 'service' | 'receiver' | 'provider') =>
    kind === 'activity'
      ? 'Activity'
      : kind === 'service'
        ? 'Service'
        : kind === 'receiver'
          ? 'Broadcast receiver'
          : 'Content provider',
  manifest: 'AndroidManifest.xml (decoded)',
  fileList: (count: number) => `Files (${count.toLocaleString('en-US')})`,
  path: 'Path',
  size: 'Size',
  compressed: 'Compressed',
  stored: 'Stored',
  moreEntries: (count: number) => `${pluralize(count, 'more file')} not listed.`,
  summary: (name: string, version: string) => `${name}, version ${version}.`,
});
