import { parseTable, writeTable } from '@/engines/csv-table';
import {
  addressIsEmpty,
  displayName,
  emptyAddress,
  emptyContact,
  isEmptyContact,
  type Address,
  type Contact,
  type Typed,
} from './contact';
import { s } from './strings';

/*
 * Contacts as CSV. Writing uses columns of this tool's own, one set per email, phone,
 * address and website, as many as the contact with the most needs. Reading
 * recognises those columns and the usual ones of address-book exports ("First
 * Name", "E-mail 2 Address", "Business Phone", "Address 1 - City"…) by the words in
 * each heading.
 */

type AddressPart = Exclude<keyof Address, 'types'>;

/* ---------- writing ---------- */

export function contactsToCsv(contacts: readonly Contact[]): string {
  const most = (pick: (c: Contact) => number, least: number) => {
    let max = least;
    for (const contact of contacts) {
      const count = pick(contact);
      if (count > max) max = count;
    }
    return max;
  };
  const emails = most((c) => c.emails.length, 1);
  const phones = most((c) => c.phones.length, 1);
  const addresses = most((c) => c.addresses.length, 0);
  const urls = most((c) => c.urls.length, 0);
  const hasPoBox = contacts.some((c) => c.addresses.some((a) => a.poBox));
  const hasExtended = contacts.some((c) => c.addresses.some((a) => a.extended));
  const parts: { part: AddressPart; heading: (n: number) => string }[] = [
    ...(hasPoBox ? [{ part: 'poBox' as const, heading: s.colPoBox }] : []),
    ...(hasExtended ? [{ part: 'extended' as const, heading: s.colExtended }] : []),
    { part: 'street', heading: s.colStreet },
    { part: 'locality', heading: s.colCity },
    { part: 'region', heading: s.colRegion },
    { part: 'postalCode', heading: s.colPostalCode },
    { part: 'country', heading: s.colCountry },
  ];

  const header = [
    s.colFullName,
    s.colPrefix,
    s.colGiven,
    s.colMiddle,
    s.colFamily,
    s.colSuffix,
    s.colNickname,
    s.colOrg,
    s.colTitle,
    s.colBirthday,
  ];
  for (let n = 1; n <= emails; n++) header.push(s.colEmail(n), s.colEmailType(n));
  for (let n = 1; n <= phones; n++) header.push(s.colPhone(n), s.colPhoneType(n));
  for (let n = 1; n <= addresses; n++) {
    header.push(...parts.map((p) => p.heading(n)), s.colAddressType(n));
  }
  for (let n = 1; n <= urls; n++) header.push(s.colWebsite(n));
  header.push(s.colNote);

  const typed = (list: readonly Typed[], count: number) => {
    const cells: string[] = [];
    for (let i = 0; i < count; i++)
      cells.push(list[i]?.value ?? '', list[i]?.types.join(', ') ?? '');
    return cells;
  };
  const rows = contacts.map((c) => {
    const row = [
      displayName(c),
      c.prefix,
      c.given,
      c.additional,
      c.family,
      c.suffix,
      c.nickname,
      c.org,
      c.title,
      c.birthday,
      ...typed(c.emails, emails),
      ...typed(c.phones, phones),
    ];
    for (let i = 0; i < addresses; i++) {
      const a = c.addresses[i];
      row.push(...parts.map((p) => a?.[p.part] ?? ''), a?.types.join(', ') ?? '');
    }
    for (let i = 0; i < urls; i++) row.push(c.urls[i]?.value ?? '');
    row.push(c.note);
    return row;
  });
  return writeTable([header, ...rows], { delimiter: 'comma', newline: '\r\n' }) + '\r\n';
}

/* ---------- reading ---------- */

type Scalar =
  | 'fullName'
  | 'given'
  | 'family'
  | 'additional'
  | 'prefix'
  | 'suffix'
  | 'nickname'
  | 'org'
  | 'title'
  | 'birthday'
  | 'note';

type Role =
  | { kind: 'scalar'; field: Scalar }
  | { kind: 'email' | 'phone' | 'url'; group: string; isType: boolean; types: string[] }
  | { kind: 'address'; group: string; part: AddressPart | 'types'; types: string[] };

const SCALAR_HEADINGS = new Map<string, Scalar>([
  ['fullname', 'fullName'],
  ['name', 'fullName'],
  ['displayname', 'fullName'],
  ['fn', 'fullName'],
  ['firstname', 'given'],
  ['givenname', 'given'],
  ['lastname', 'family'],
  ['familyname', 'family'],
  ['surname', 'family'],
  ['middlename', 'additional'],
  ['additionalname', 'additional'],
  ['prefix', 'prefix'],
  ['nameprefix', 'prefix'],
  ['suffix', 'suffix'],
  ['namesuffix', 'suffix'],
  ['nickname', 'nickname'],
  ['organization', 'org'],
  ['organisation', 'org'],
  ['company', 'org'],
  ['organizationname', 'org'],
  ['organization1name', 'org'],
  ['jobtitle', 'title'],
  ['title', 'title'],
  ['organizationtitle', 'title'],
  ['organization1title', 'title'],
  ['birthday', 'birthday'],
  ['bday', 'birthday'],
  ['birthdate', 'birthday'],
  ['dateofbirth', 'birthday'],
  ['note', 'note'],
  ['notes', 'note'],
]);

// Tried in this order: "countryregion" is a country, not a region.
const ADDRESS_WORDS: [string, AddressPart][] = [
  ['country', 'country'],
  ['street', 'street'],
  ['pobox', 'poBox'],
  ['extended', 'extended'],
  ['city', 'locality'],
  ['locality', 'locality'],
  ['postalcode', 'postalCode'],
  ['postcode', 'postalCode'],
  ['zip', 'postalCode'],
  ['region', 'region'],
  ['state', 'region'],
  ['province', 'region'],
];

const ADDRESS_GROUP_NOISE =
  /country|region|street|pobox|extended|city|locality|postalcode|postcode|zip|state|province|address|type|label/g;

/** "businesscountryregion" and "businessstreet" both belong to the address "business". */
function addressGroup(h: string, number: string): string {
  return h.replace(ADDRESS_GROUP_NOISE, '') || number;
}

function normalise(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function typesFromWords(h: string): string[] {
  if (/mobile|cell/.test(h)) return ['cell'];
  if (/fax/.test(h)) return ['fax'];
  if (/pager/.test(h)) return ['pager'];
  if (/business|work|office|company/.test(h)) return ['work'];
  if (/home|private|personal/.test(h)) return ['home'];
  if (/other/.test(h)) return ['other'];
  return [];
}

function roleOf(heading: string, hasJobTitle: boolean): Role | null {
  const h = normalise(heading);
  if (h === 'title' && hasJobTitle) return { kind: 'scalar', field: 'prefix' };
  const scalar = SCALAR_HEADINGS.get(h);
  if (scalar) return { kind: 'scalar', field: scalar };
  const number = /\d+/.exec(h)?.[0] ?? '1';
  const isType = /(type|label)$/.test(h);
  if (/mail/.test(h) && !/display/.test(h)) {
    return { kind: 'email', group: number, isType, types: typesFromWords(h) };
  }
  if (/website|webpage|homepage|url/.test(h)) {
    return { kind: 'url', group: number, isType, types: typesFromWords(h) };
  }
  for (const [word, part] of ADDRESS_WORDS) {
    if (h.includes(word)) {
      return { kind: 'address', group: addressGroup(h, number), part, types: typesFromWords(h) };
    }
  }
  if (/address/.test(h) && isType) {
    return { kind: 'address', group: addressGroup(h, number), part: 'types', types: [] };
  }
  if (/phone|mobile|cell|tel|fax|pager/.test(h)) {
    // "Business Phone" and "Business Phone 2" are different numbers; so are "Phone 1" and "Phone 2".
    const group = isType
      ? h.replace(/(type|label)$/, '').replace(/value$/, '')
      : h.replace(/value$/, '');
    return { kind: 'phone', group, isType, types: typesFromWords(h) };
  }
  return null;
}

/** A cell may hold several values (some exports join them with " ::: "). */
function values(cell: string): string[] {
  return cell
    .split(' ::: ')
    .map((v) => v.trim())
    .filter(Boolean);
}

function typeWords(cell: string): string[] {
  return cell
    .toLowerCase()
    .split(/[,;\s]+/)
    .map((t) => t.replace(/^\*\s*/, '').trim())
    .filter((t) => /^[a-z0-9-]+$/.test(t) && !['internet', 'smtp', 'pref', 'voice'].includes(t));
}

export type CsvContacts = { contacts: Contact[]; unusedColumns: string[] };

/** Reads contacts from CSV with a heading row. The delimiter is detected. */
export function csvToContacts(text: string): CsvContacts {
  const table = parseTable(text, 'auto');
  const [head, ...body] = table.rows;
  if (!head) return { contacts: [], unusedColumns: [] };
  const hasJobTitle = head.cells.some((cell) => normalise(cell) === 'jobtitle');
  const roles = head.cells.map((cell) => roleOf(cell, hasJobTitle));
  const unusedColumns = head.cells.filter((cell, i) => cell.trim() && !roles[i]);

  const contacts: Contact[] = [];
  for (const row of body) {
    const contact = emptyContact();
    const typedGroups = new Map<
      string,
      { kind: 'email' | 'phone' | 'url'; values: string[]; types: string[] }
    >();
    const addressGroups = new Map<string, Address>();
    row.cells.forEach((cell, i) => {
      const role = roles[i];
      if (!role || !cell.trim()) return;
      if (role.kind === 'scalar') {
        contact[role.field] = cell.trim();
      } else if (role.kind === 'address') {
        const key = role.group;
        const address = addressGroups.get(key) ?? { ...emptyAddress(), types: role.types };
        if (role.part === 'types') address.types = typeWords(cell);
        else address[role.part] = cell.trim();
        addressGroups.set(key, address);
      } else {
        const key = `${role.kind}:${role.group}`;
        const group = typedGroups.get(key) ?? { kind: role.kind, values: [], types: role.types };
        if (role.isType) group.types = typeWords(cell);
        else for (const value of values(cell)) group.values.push(value);
        typedGroups.set(key, group);
      }
    });
    for (const group of typedGroups.values()) {
      const list =
        group.kind === 'email'
          ? contact.emails
          : group.kind === 'phone'
            ? contact.phones
            : contact.urls;
      for (const value of group.values) list.push({ value, types: [...group.types] });
    }
    for (const address of addressGroups.values()) {
      if (!addressIsEmpty(address)) contact.addresses.push(address);
    }
    if (!isEmptyContact(contact)) contacts.push(contact);
  }
  return { contacts, unusedColumns };
}
