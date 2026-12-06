import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'apk-inspector',
  category: 'files',
  title: 'Android APK Inspector',
  description:
    'See an Android app’s package name, version, SDK levels, permissions, components and file list by reading its .apk, with no install.',
  intro:
    'An .apk is a ZIP archive with a compiled AndroidManifest.xml inside. This tool decodes that manifest and shows what the app declares: its package name and version, the oldest Android it runs on and the one it targets, every permission it asks for (with the ones Android asks you about marked), its activities, services, receivers and providers, and the native code it carries.\n\nIt also writes the manifest back out as readable XML and lists every file in the package. Only the archive’s directory and the two files it needs are read, so even a large game opens at once, and nothing leaves your device.',
  keywords: [
    'apk analyzer',
    'android manifest',
    'app permissions',
    'package name',
    'version code',
    'target sdk',
    'apk contents',
    'androidmanifest.xml',
  ],
  related: [
    'files/zip-browser',
    'files/file-inspector',
    'files/pe-elf-inspector',
    'security/hash-generator',
    'files/zip-extractor',
  ],
  howItWorks: [
    'The archive’s central directory is read from the end of the file, giving the full file list without reading anything else.',
    'AndroidManifest.xml is expanded and decoded from Android’s binary XML format: its string pool, namespaces, elements and typed attribute values.',
    'Values the manifest only refers to, such as the app name, are looked up in resources.arsc, preferring the default language and screen settings.',
    'Signature schemes are detected from the META-INF folder (v1) and the APK Signing Block before the directory (v2, v3, v3.1).',
  ],
  faq: [
    {
      q: 'Does this verify that the app is genuine or safe?',
      a: 'No. It reports which signature schemes are present but does not check the certificates, and it does not scan the code. Use it to see what an app asks for, not as a verdict on whether to trust it.',
    },
    {
      q: 'Which permissions are marked as asked at run time?',
      a: 'Those Android classes as dangerous, such as the camera, microphone, location, contacts and SMS. The app must ask you for them while running. The others are granted when the app is installed.',
    },
    {
      q: 'Can it open .aab, .xapk or .apks files?',
      a: 'Not directly. An app bundle stores its manifest in another format, and .xapk and .apks files are archives of several APKs: extract the base APK from them with a ZIP tool and open that.',
    },
    {
      q: 'Is the APK uploaded or installed?',
      a: 'Neither. The file is read in pieces on this device, and only the directory, the manifest and the resource table are decompressed.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.android.package-archive'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Inspect app',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['application/vnd.android.package-archive'],
  },
  limits: { maxInputBytes: 8 * 1024 ** 3 },
});
