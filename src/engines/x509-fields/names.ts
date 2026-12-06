import type { AttributeTypeAndValue, RelativeDistinguishedNames } from 'pkijs';
import { toHex } from '@/engines/hex-dump';
import { ToolError } from '@/lib/errors';
import { loadPki } from './load';
import { OID_NAMES, isOid, oidLabel } from './oids';
import { s } from './strings';

/**
 * One field of a distinguished name. `type` is a short name (CN, O, OU, L,
 * ST, C, emailAddress, serialNumber, DC…) or, for a field the table does not
 * know, its dotted OID. `encoded` marks a value read from a field that was
 * not a string: it is then `#` and the hex of its DER, as RFC 4514 writes it.
 * `sameRdn` marks a field read from a multi-valued RDN that shares that RDN
 * with the field before it (`formatName` joins the two with `+`).
 */
export type NameAttribute = { type: string; value: string; encoded?: boolean; sameRdn?: boolean };

/** The most fields a name built here may have. */
export const MAX_NAME_FIELDS = 32;

type Encoding = 'directory' | 'printable' | 'ia5' | 'country';
type Rule = { max: number; encoding: Encoding };

// Upper bounds from RFC 5280 Appendix A where it sets one; DC is one DNS label.
const RULES: Readonly<Record<string, Rule>> = {
  '2.5.4.3': { max: 64, encoding: 'directory' },
  '2.5.4.5': { max: 64, encoding: 'printable' },
  '2.5.4.6': { max: 2, encoding: 'country' },
  '2.5.4.7': { max: 128, encoding: 'directory' },
  '2.5.4.8': { max: 128, encoding: 'directory' },
  '2.5.4.10': { max: 64, encoding: 'directory' },
  '2.5.4.11': { max: 64, encoding: 'directory' },
  '2.5.4.12': { max: 64, encoding: 'directory' },
  '2.5.4.17': { max: 40, encoding: 'directory' },
  '2.5.4.46': { max: 64, encoding: 'printable' },
  '0.9.2342.19200300.100.1.25': { max: 63, encoding: 'ia5' },
  '1.2.840.113549.1.9.1': { max: 255, encoding: 'ia5' },
  '1.3.6.1.4.1.311.60.2.1.3': { max: 2, encoding: 'country' },
};
const DEFAULT_RULE: Rule = { max: 256, encoding: 'directory' };

// Name-field OIDs are the ones before the extensions in the table (2.5.4.*, DC, UID, e-mail, EV).
const NAME_OIDS = Object.keys(OID_NAMES).filter(
  (oid) =>
    oid.startsWith('2.5.4.') ||
    oid.startsWith('0.9.2342.19200300.100.1.') ||
    oid === '1.2.840.113549.1.9.1' ||
    oid.startsWith('1.3.6.1.4.1.311.60.2.1.'),
);

const TYPE_TO_OID = new Map<string, string>();
for (const oid of NAME_OIDS) TYPE_TO_OID.set(oidLabel(oid).toLowerCase(), oid);
// Spellings people write for the same fields.
for (const [alias, oid] of [
  ['e', '1.2.840.113549.1.9.1'],
  ['email', '1.2.840.113549.1.9.1'],
  ['s', '2.5.4.8'],
  ['commonname', '2.5.4.3'],
  ['organizationname', '2.5.4.10'],
  ['organizationalunitname', '2.5.4.11'],
  ['localityname', '2.5.4.7'],
  ['stateorprovincename', '2.5.4.8'],
  ['countryname', '2.5.4.6'],
  ['domaincomponent', '0.9.2342.19200300.100.1.25'],
] as const) {
  TYPE_TO_OID.set(alias, oid);
}

/** The OID of a name field written as a short name, an alias or a dotted OID; null if unknown. */
export function nameTypeOid(type: string): string | null {
  const trimmed = type.trim();
  if (isOid(trimmed)) return trimmed;
  return TYPE_TO_OID.get(trimmed.toLowerCase()) ?? null;
}

const PRINTABLE = /^[A-Za-z0-9 '()+,\-./:=?]*$/;
const PRINTABLE_CHAR = /[^A-Za-z0-9 '()+,\-./:=?]/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const NOT_ASCII = /[^\u0000-\u007f]/u;

/** Length in code points: the limits count characters, not UTF-16 units. */
function characters(value: string): number {
  return Array.from(value).length;
}

/**
 * Checks and normalises the fields of a name: each type known or a dotted
 * OID, each value present, within the standard's length, free of control
 * characters and writable in the string type the field needs. Types come back
 * in their short form and the country upper-cased. Throws a ToolError naming
 * the field otherwise.
 */
export function checkName(attributes: readonly NameAttribute[]): NameAttribute[] {
  if (attributes.length > MAX_NAME_FIELDS) {
    throw new ToolError(s.tooManyNameFields(MAX_NAME_FIELDS));
  }
  return attributes.map(({ type, value }) => {
    const oid = nameTypeOid(type);
    if (!oid) throw new ToolError(s.unknownNameType(type));
    const name = oidLabel(oid);
    const rule = RULES[oid] ?? DEFAULT_RULE;
    if (value === '') throw new ToolError(s.emptyNameValue(name));
    if (CONTROL.test(value)) throw new ToolError(s.controlCharacter(name));
    if (rule.encoding === 'country') {
      if (!/^[A-Za-z]{2}$/.test(value)) throw new ToolError(s.badCountry);
      return { type: name, value: value.toUpperCase() };
    }
    if (characters(value) > rule.max) throw new ToolError(s.nameTooLong(name, rule.max));
    if (rule.encoding === 'printable') {
      const bad = PRINTABLE_CHAR.exec(value);
      if (bad) throw new ToolError(s.notPrintable(name, bad[0]));
    }
    if (rule.encoding === 'ia5') {
      const bad = NOT_ASCII.exec(value);
      if (bad) throw new ToolError(s.notAscii(name, bad[0]));
    }
    return { type: name, value };
  });
}

/**
 * Builds the ASN.1 name for a list of fields, in the order given, one field
 * to each relative distinguished name (never a multi-valued RDN). The country, serialNumber and
 * dnQualifier are PrintableString; emailAddress and DC are IA5String; every
 * other field is PrintableString when its characters allow and UTF8String
 * when they do not. Checks the fields first (see `checkName`).
 */
export async function buildName(
  attributes: readonly NameAttribute[],
): Promise<RelativeDistinguishedNames> {
  const fields = checkName(attributes);
  const { pkijs, asn1js } = await loadPki();
  const rdns = fields.map(({ type, value }) => {
    const oid = nameTypeOid(type) ?? type;
    const encoding = (RULES[oid] ?? DEFAULT_RULE).encoding;
    const asn1Value =
      encoding === 'ia5'
        ? new asn1js.IA5String({ value })
        : encoding !== 'directory' || PRINTABLE.test(value)
          ? new asn1js.PrintableString({ value })
          : new asn1js.Utf8String({ value });
    const field = new pkijs.AttributeTypeAndValue({ type: oid, value: asn1Value });
    return new asn1js.Set({ value: [field.toSchema()] });
  });
  // pkijs would put every field into one multi-valued RDN; build the SETs here and parse them
  // back, so the object keeps this encoding.
  const der = new asn1js.Sequence({ value: rdns }).toBER();
  return pkijs.RelativeDistinguishedNames.fromBER(der);
}

function attributeValue(field: AttributeTypeAndValue): { value: string; encoded?: boolean } {
  const asn1 = field.value as unknown as {
    valueBlock?: { value?: unknown };
    toBER?: () => ArrayBuffer;
  };
  const text = asn1.valueBlock?.value;
  if (typeof text === 'string') return { value: text };
  const der = asn1.toBER ? new Uint8Array(asn1.toBER()) : new Uint8Array(0);
  return { value: `#${toHex(der, '')}`, encoded: true };
}

/** How many fields each RDN of a name holds, as encoded; null when that cannot be read. */
function rdnSizes(name: RelativeDistinguishedNames): number[] | null {
  try {
    const sets = name.toSchema().valueBlock.value as unknown as {
      valueBlock?: { value?: unknown[] };
    }[];
    return sets.map((set) => set.valueBlock?.value?.length ?? 0);
  } catch {
    return null;
  }
}

/**
 * The fields of a parsed name, in the order they are stored. Values of any
 * directory string type (PrintableString, UTF8String, IA5String, BMPString,
 * TeletexString, UniversalString) come back as text; anything else as hex.
 * A multi-valued RDN comes back as its separate fields, each after the first
 * marked `sameRdn`.
 */
export function readName(name: RelativeDistinguishedNames): NameAttribute[] {
  const fields: NameAttribute[] = name.typesAndValues.map((field) => ({
    type: oidLabel(field.type),
    ...attributeValue(field),
  }));
  // pkijs flattens the RDNs; the encoding still says which fields shared one.
  const sizes = rdnSizes(name);
  if (!sizes || sizes.reduce((sum, size) => sum + size, 0) !== fields.length) return fields;
  let start = 0;
  for (const size of sizes) {
    for (let index = start + 1; index < start + size; index += 1) {
      const field = fields[index];
      if (field) fields[index] = { ...field, sameRdn: true };
    }
    start += size;
  }
  return fields;
}

function escapeValue(value: string): string {
  const chars = [...value];
  const last = chars.length - 1;
  return chars
    .map((char, index) => {
      if ('\\"+,;<>'.includes(char)) return `\\${char}`;
      if (char === '\u0000') return '\\00';
      if (index === 0 && (char === ' ' || char === '#')) return `\\${char}`;
      if (index === last && char === ' ') return '\\ ';
      return char;
    })
    .join('');
}

/**
 * A name as an RFC 4514 string: the last RDN first, RDNs joined by commas,
 * the fields of a multi-valued RDN by `+`, special characters escaped with a
 * backslash (`CN=example.com,O=Example\, Inc.,C=US`). Field types use the
 * same short names as `readName`.
 */
export function formatName(attributes: readonly NameAttribute[]): string {
  const rdns: NameAttribute[][] = [];
  for (const field of attributes) {
    const last = rdns.at(-1);
    if (field.sameRdn && last) last.push(field);
    else rdns.push([field]);
  }
  return rdns
    .reverse()
    .map((rdn) =>
      rdn
        .map(({ type, value, encoded }) => `${type}=${encoded ? value : escapeValue(value)}`)
        .join('+'),
    )
    .join(',');
}
