import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import { ADDRESS_PARTS, SCALARS, type Address, type Contact, type Typed } from './contact';
import { contactsToCsv, csvToContacts } from './csv';
import type { Options } from './options';
import { s } from './strings';
import { parseVcards, writeVcard } from './vcard';

/* ---------- duplicates ---------- */

function emailKey(value: string): string {
  return value.trim().toLowerCase();
}

type Phone = { digits: string; international: boolean };

/**
 * A phone number's digits. Written with + or 00 it is international and starts with a country
 * code; otherwise it is national, and a leading trunk 0 is dropped. Numbers of fewer than seven
 * digits (short codes, extensions) are not compared at all.
 */
function phoneOf(value: string): Phone | null {
  const digits = value.replace(/\D/g, '');
  const phone = value.trim().startsWith('+')
    ? { digits, international: true }
    : digits.startsWith('00')
      ? { digits: digits.slice(2), international: true }
      : { digits: digits.replace(/^0/, ''), international: false };
  return phone.digits.length >= 7 ? phone : null;
}

// Country codes are one to three digits long.
const COUNTRY_CODE_LENGTHS = [0, 1, 2, 3] as const;

/** The national numbers an international one could be written as: without its country code. */
function nationalForms(phone: Phone): string[] {
  return COUNTRY_CODE_LENGTHS.map((k) => phone.digits.slice(k)).filter((d) => d.length >= 7);
}

/**
 * The same number: equal digits, or an international number and the national number it is
 * written as. So +44 20 7946 0000 equals 020 7946 0000, but (212) 555-0134 is not (312) 555-0134.
 */
function samePhone(a: string, b: string): boolean {
  const x = phoneOf(a);
  const y = phoneOf(b);
  if (!x || !y) return a.trim() === b.trim();
  if (x.international === y.international) return x.digits === y.digits;
  const [intl, national] = x.international ? [x, y] : [y, x];
  return nationalForms(intl).includes(national.digits);
}

function sameContact(contact: Contact): string {
  return JSON.stringify(contact);
}

function mergeTyped(
  into: Typed[],
  from: readonly Typed[],
  same: (a: string, b: string) => boolean,
): void {
  for (const item of from) {
    const existing = into.find((other) => same(other.value, item.value));
    if (!existing) into.push({ value: item.value, types: [...item.types] });
    else existing.types = [...new Set([...existing.types, ...item.types])];
  }
}

function addressKey(address: Address): string {
  return ADDRESS_PARTS.map((part) => address[part].trim().toLowerCase()).join('|');
}

/** Folds `from` into `into`: blanks are filled, lists are combined without repeats. */
function mergeInto(into: Contact, from: Contact): void {
  for (const key of SCALARS) {
    if (key === 'note') continue;
    if (!into[key].trim()) into[key] = from[key];
  }
  if (from.note.trim() && !into.note.includes(from.note.trim())) {
    into.note = into.note.trim() ? `${into.note}\n${from.note}` : from.note;
  }
  mergeTyped(into.emails, from.emails, (a, b) => (emailKey(a) || a) === (emailKey(b) || b));
  mergeTyped(into.phones, from.phones, samePhone);
  mergeTyped(into.urls, from.urls, (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase());
  for (const address of from.addresses) {
    if (!into.addresses.some((a) => addressKey(a) === addressKey(address))) {
      into.addresses.push({ ...address, types: [...address.types] });
    }
  }
  for (const line of from.extra) if (!into.extra.includes(line)) into.extra.push(line);
}

/**
 * Merges contacts that are the same person: they share an email address or a phone number, or
 * are identical. Chains merge too (A shares an email with B, B a phone with C). The first of each
 * group keeps its place and its values; the others fill its blanks.
 */
export function mergeDuplicates(contacts: readonly Contact[]): Contact[] {
  const parent = contacts.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] ?? root;
    while (parent[i] !== root) {
      const next = parent[i] ?? root;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  const owner = new Map<string, number>();
  const link = (key: string, i: number) => {
    const seen = owner.get(key);
    if (seen === undefined) owner.set(key, i);
    else {
      const a = find(seen);
      const b = find(i);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  };
  contacts.forEach((contact, i) => {
    for (const email of contact.emails)
      if (emailKey(email.value)) link(`e:${emailKey(email.value)}`, i);
    for (const { value } of contact.phones) {
      const phone = phoneOf(value);
      if (phone) link(`${phone.international ? 'i' : 'n'}:${phone.digits}`, i);
    }
    link(`c:${sameContact(contact)}`, i);
  });
  // Once every national number is known, an international one joins any it could be written as.
  contacts.forEach((contact, i) => {
    for (const { value } of contact.phones) {
      const phone = phoneOf(value);
      if (!phone?.international) continue;
      for (const national of nationalForms(phone)) {
        if (owner.has(`n:${national}`)) link(`n:${national}`, i);
      }
    }
  });
  const merged = new Map<number, Contact>();
  contacts.forEach((contact, i) => {
    const root = find(i);
    const target = merged.get(root);
    if (target) mergeInto(target, contact);
    else merged.set(root, structuredClone(contact));
  });
  return [...merged.values()];
}

/* ---------- the tool ---------- */

export type Result = { output: string; notice?: { tone: Tone; text: string } };

export function transform(input: string, options: Options): Result {
  const fromCsv = options.direction === 'csv-to-vcf';
  let contacts: Contact[];
  let unused: string[] = [];
  if (fromCsv) {
    const read = csvToContacts(input);
    contacts = read.contacts;
    unused = read.unusedColumns;
    if (contacts.length === 0) throw new ToolError(s.noCsvContacts);
  } else {
    if (!/BEGIN:VCARD/i.test(input)) throw new ToolError(s.noVcards);
    contacts = parseVcards(input);
    if (contacts.length === 0) throw new ToolError(s.noVcards);
  }

  const before = contacts.length;
  if (options.dedupe) contacts = mergeDuplicates(contacts);
  const merged = before - contacts.length;

  const toCsv = options.direction === 'vcf-to-csv';
  const output = toCsv
    ? contactsToCsv(contacts)
    : contacts.map((c) => writeVcard(c, options.version, true)).join('');

  const parts = [
    merged > 0 ? s.mergedCount(contacts.length, merged) : s.contactCount(contacts.length),
  ];
  if (toCsv && contacts.some((c) => c.extra.length > 0)) parts.push(s.extraLeftOut);
  if (unused.length > 0) parts.push(s.unusedColumns(unused.join(', ')));
  const warn = parts.length > 1;
  return { output, notice: { tone: warn ? 'warn' : 'ok', text: parts.join(' ') } };
}
