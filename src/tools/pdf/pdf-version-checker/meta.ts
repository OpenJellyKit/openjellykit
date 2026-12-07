import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-version-checker',
  category: 'pdf',
  title: 'PDF Version Checker',
  description:
    'See which PDF version a file is, whether it is encrypted, tagged for accessibility and set up for fast web view.',
  intro:
    'Some print shops, archives and upload forms only take certain PDF versions, or insist on tagged or unencrypted files. Drop a PDF here to see its version, the encryption method and the permissions its author set, whether it is tagged for screen readers, and whether it is linearized so the first page shows while the rest downloads.\n\nThe report also counts the times the file was saved by incremental update, and lists the PDF/A, PDF/X and PDF/UA claims written in its metadata. The file is read on your device and is never uploaded.',
  keywords: [
    'pdf version',
    'which pdf version',
    'pdf 1.4',
    'pdf 1.7',
    'pdf 2.0',
    'is my pdf encrypted',
    'tagged pdf',
    'linearized pdf',
    'fast web view',
    'pdf permissions',
    'pdf/a check',
  ],
  related: [
    'pdf/pdf-structure-inspector',
    'pdf/pdf-font-inspector',
    'pdf/pdf-color-space-inspector',
    'pdf/unlock-pdf',
    'pdf/pdf-metadata-editor',
  ],
  howItWorks: [
    'The version comes from the %PDF- header at the start of the file, raised to the catalog’s /Version entry when that names a later one, which is how readers decide.',
    'Encryption, its method and the permission bits are read from the encryption dictionary itself, so they are reported even for a file that needs a password to open.',
    'A file counts as linearized when its first object is a linearization dictionary whose declared length matches the real file. If the file changed afterwards, fast web view is reported as lost.',
    'Tagging is reported when the catalog marks the file as tagged and has a structure tree. Standard claims are read from the XMP metadata and are not validated.',
  ],
  faq: [
    {
      q: 'Why does the header say 1.4 but the report says 1.7?',
      a: 'A file updated by a later program can keep its old header and declare the newer version in its document catalog instead. Readers use the later of the two, and so does this report; both are shown.',
    },
    {
      q: 'Can it tell me whether a password is needed to open the file?',
      a: 'It reports that the file is encrypted, how, and which permissions are set. Whether an empty password opens it depends on the keys inside, which this tool does not try. For an encrypted file whose objects are hidden, tagging and standard claims cannot be read.',
    },
    {
      q: 'Does a PDF/A claim mean the file is valid PDF/A?',
      a: 'No. The claim is what the producing program wrote in the metadata. Only a full validator can confirm the file meets the standard.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 300 MB are accepted. The whole file is read into memory in the background, so very large files take a few seconds.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Check version',
    intent: 'inspect',
    relevance: 15,
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
  preset: { of: 'pdf/pdf-structure-inspector', values: { view: 'version' } },
});
