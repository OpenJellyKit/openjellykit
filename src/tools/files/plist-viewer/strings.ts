import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/plist-viewer', {
  inputLabel: 'XML property list',
  placeholder: 'Paste the XML of a .plist file, or drop a binary or XML .plist file.',
  dropTitle: 'Drop a .plist file',
  dropHint: 'Binary (bplist00) or XML. Read on this device.',
  resultTitle: 'Property list',
  emptyHint: 'Paste XML or drop a .plist file to see what it holds.',

  view: 'Show as',
  viewXml: 'XML plist',
  viewJson: 'JSON',

  summary: (format: string, values: number) =>
    `${format} property list, ${pluralize(values, 'value')}.`,
  formatBinary: 'Binary',
  formatXml: 'XML',

  details: 'Details',
  format: 'Format',
  topLevel: 'Top-level type',
  values: 'Values',
  keys: 'Keys at the top level',
  depth: 'Deepest nesting',
  objectTable: 'Objects in the binary table',
  levels: (count: number) => pluralize(count, 'level'),

  typeDict: 'Dictionary',
  typeArray: 'Array',
  typeString: 'String',
  typeInteger: 'Integer',
  typeReal: 'Real number',
  typeBoolean: 'Boolean',
  typeDate: 'Date',
  typeData: 'Data',
  typeUid: 'UID (keyed archive reference)',
  typeNull: 'Null',

  xmlTitle: 'As an XML property list',
  jsonTitle: 'As JSON',

  nullNote: (count: number) =>
    `${pluralize(count, 'null value')} cannot be written in an XML property list, so ${count === 1 ? 'it is' : 'they are'} shown as an empty string.`,
  uidNote:
    'This is a keyed archive (NSKeyedArchiver). UID values are references to other objects in the $objects array and are written as CF$UID dictionaries, as Apple tools do.',
  numberNote:
    'Integers too large for JavaScript are written in full in the JSON; some programs will round them when they read it.',
  nonFiniteNote:
    'JSON has no NaN or infinity, so real numbers with those values are written as null.',

  // Errors
  empty: 'There is nothing to read. Paste a property list or drop a .plist file.',
  openStep:
    'This looks like an old-style (OpenStep) text property list. Only binary and XML property lists can be read.',
  binaryText:
    'This is a binary property list pasted as text, which damages its bytes. Drop the .plist file itself instead.',
  binaryVersion: (version: string) =>
    `This binary property list is version ${version}. Only version 00, the one macOS and iOS write, can be read.`,
  notPlist: 'This is not a property list. It is neither a binary plist nor XML.',
  notXml: 'The XML of this property list is not well formed.',
  truncated: 'The binary property list is cut short or damaged: its trailer does not fit the file.',
  badTrailer: 'The binary property list has an impossible trailer, so its objects cannot be found.',
  badOffset: (ref: number) =>
    `Object ${ref} of the binary property list points outside the file. The file is damaged.`,
  badMarker: (marker: string, ref: number) =>
    `Object ${ref} has the type marker ${marker}, which no binary property list uses. The file is damaged.`,
  cycle: (ref: number) =>
    `Object ${ref} contains itself, which a property list cannot do. The file is damaged or hostile.`,
  tooDeep: (limit: number) => `The property list is nested more than ${limit} levels deep.`,
  tooLarge:
    'The property list expands to more than this tool can show (over a million values or 16 million characters).',
  keyNotString: (ref: number) =>
    `Dictionary ${ref} has a key that is not a string. The file is damaged.`,
  badRoot: (name: string) => `The root element is <${name}>, not <plist>.`,
  noValue: 'The <plist> element holds no value.',
  manyValues: 'The <plist> element holds more than one value.',
  unknownElement: (name: string) => `<${name}> is not a property list element.`,
  oddDict: 'A <dict> must hold a <key> before every value.',
  keyExpected: (name: string) => `A <dict> has <${name}> where a <key> was expected.`,
  badInteger: (text: string) => `“${text}” is not an integer.`,
  badReal: (text: string) => `“${text}” is not a number.`,
  badDate: (text: string) =>
    `“${text}” is not a property list date. Dates are written as 2024-05-01T09:30:00Z.`,
  badData: 'A <data> element does not hold valid Base64.',
  childElement: (name: string) => `<${name}> holds an element, but it may hold only text.`,
  badDateValue: 'A date in the property list lies outside the range a calendar can show.',

  sample: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDisplayName</key>
	<string>Field Notes</string>
	<key>CFBundleIdentifier</key>
	<string>com.example.fieldnotes</string>
	<key>CFBundleShortVersionString</key>
	<string>2.4.1</string>
	<key>CFBundleVersion</key>
	<integer>412</integer>
	<key>LSRequiresIPhoneOS</key>
	<true/>
	<key>NSCameraUsageDescription</key>
	<string>Photos you take are attached to the note you are writing.</string>
	<key>UISupportedInterfaceOrientations</key>
	<array>
		<string>UIInterfaceOrientationPortrait</string>
		<string>UIInterfaceOrientationLandscapeLeft</string>
	</array>
	<key>MinimumZoom</key>
	<real>0.75</real>
	<key>ReleaseDate</key>
	<date>2026-03-14T09:30:00Z</date>
	<key>IconChecksum</key>
	<data>3q2+7w==</data>
</dict>
</plist>
`,
});
