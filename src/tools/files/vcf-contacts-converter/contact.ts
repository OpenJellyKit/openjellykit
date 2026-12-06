/** One contact, in the fields the CSV columns and the vCard writer share. */

export type Typed = { value: string; types: string[] };

export type Address = {
  poBox: string;
  extended: string;
  street: string;
  locality: string;
  region: string;
  postalCode: string;
  country: string;
  types: string[];
};

export type Contact = {
  fullName: string;
  family: string;
  given: string;
  additional: string;
  prefix: string;
  suffix: string;
  nickname: string;
  org: string;
  title: string;
  birthday: string;
  note: string;
  emails: Typed[];
  phones: Typed[];
  urls: Typed[];
  addresses: Address[];
  /** Other vCard lines (photo, categories, custom fields…), unfolded, kept as written. */
  extra: string[];
};

export const SCALARS = [
  'fullName',
  'prefix',
  'given',
  'additional',
  'family',
  'suffix',
  'nickname',
  'org',
  'title',
  'birthday',
  'note',
] as const;

export const ADDRESS_PARTS = [
  'street',
  'extended',
  'poBox',
  'locality',
  'region',
  'postalCode',
  'country',
] as const;

export function emptyContact(): Contact {
  return {
    fullName: '',
    family: '',
    given: '',
    additional: '',
    prefix: '',
    suffix: '',
    nickname: '',
    org: '',
    title: '',
    birthday: '',
    note: '',
    emails: [],
    phones: [],
    urls: [],
    addresses: [],
    extra: [],
  };
}

export function emptyAddress(): Address {
  return {
    poBox: '',
    extended: '',
    street: '',
    locality: '',
    region: '',
    postalCode: '',
    country: '',
    types: [],
  };
}

export function addressIsEmpty(address: Address): boolean {
  return ADDRESS_PARTS.every((part) => address[part].trim() === '');
}

/** The name to show and to write as FN: the full name, else one built from the parts. */
export function displayName(contact: Contact): string {
  if (contact.fullName.trim()) return contact.fullName.trim();
  const built = [contact.prefix, contact.given, contact.additional, contact.family, contact.suffix]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  return built || contact.org.trim() || contact.emails[0]?.value || contact.phones[0]?.value || '';
}

export function isEmptyContact(contact: Contact): boolean {
  return (
    SCALARS.every((key) => contact[key].trim() === '') &&
    contact.emails.length === 0 &&
    contact.phones.length === 0 &&
    contact.urls.length === 0 &&
    contact.addresses.length === 0 &&
    contact.extra.length === 0
  );
}
