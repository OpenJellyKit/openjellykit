import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/vcf-contacts-converter', {
  direction: 'Convert',
  vcfToCsv: 'vCard to CSV',
  csvToVcf: 'CSV to vCard',
  vcfToVcf: 'vCard to vCard (combine and clean)',
  dedupe: 'Merge duplicates',
  dedupeHelp: 'Contacts that share an email address or phone number become one.',
  version: 'vCard version',
  v3: '3.0 (widest support)',
  v4: '4.0',
  inputLabel: 'Contacts',
  inputPlaceholder: 'Paste vCards (BEGIN:VCARD…) or CSV with a heading row, or open a file',
  outputLabel: 'Result',

  colFullName: 'Full name',
  colPrefix: 'Prefix',
  colGiven: 'Given name',
  colMiddle: 'Middle name',
  colFamily: 'Family name',
  colSuffix: 'Suffix',
  colNickname: 'Nickname',
  colOrg: 'Organization',
  colTitle: 'Job title',
  colBirthday: 'Birthday',
  colNote: 'Note',
  colEmail: (n: number) => `Email ${n}`,
  colEmailType: (n: number) => `Email ${n} type`,
  colPhone: (n: number) => `Phone ${n}`,
  colPhoneType: (n: number) => `Phone ${n} type`,
  colPoBox: (n: number) => `Address ${n} PO box`,
  colExtended: (n: number) => `Address ${n} extended`,
  colStreet: (n: number) => `Address ${n} street`,
  colCity: (n: number) => `Address ${n} city`,
  colRegion: (n: number) => `Address ${n} region`,
  colPostalCode: (n: number) => `Address ${n} postal code`,
  colCountry: (n: number) => `Address ${n} country`,
  colAddressType: (n: number) => `Address ${n} type`,
  colWebsite: (n: number) => `Website ${n}`,

  contactCount: (count: number) => `${pluralize(count, 'contact')}.`,
  mergedCount: (count: number, merged: number) =>
    `${pluralize(count, 'contact')} after merging ${pluralize(merged, 'duplicate')}.`,
  extraLeftOut:
    'Photos and other fields that have no CSV column (such as groups and custom labels) are left out.',
  unusedColumns: (names: string) => `Columns not recognised, left out: ${names}.`,
  noVcards: 'No vCards found. A vCard starts with BEGIN:VCARD. For CSV, choose CSV to vCard.',
  noCsvContacts:
    'No contacts found. The CSV needs a heading row with names such as Full name, Email or Phone, and at least one row under it.',

  sample: `BEGIN:VCARD
VERSION:3.0
FN:Amara Okafor
N:Okafor;Amara;;Dr.;
ORG:Northwind Clinic
TITLE:Head of Cardiology
EMAIL;TYPE=WORK:amara.okafor@northwind.example
TEL;TYPE=CELL:+44 7700 900123
ADR;TYPE=WORK:;;12 Harbour Street;Bristol;;BS1 4QA;United Kingdom
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:José Álvarez
N:Álvarez;José;;;
EMAIL;TYPE=HOME:jose.alvarez@mail.example
TEL;TYPE=HOME:+34 600 000 111
NOTE:Met at the conference\\, Madrid 2025
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Amara Okafor
EMAIL:AMARA.OKAFOR@northwind.example
BDAY:1984-03-02
END:VCARD
`,
});
