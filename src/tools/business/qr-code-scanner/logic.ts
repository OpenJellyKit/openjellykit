import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { charCount } from '@/lib/text';
import { s } from './strings';

export type Decoded = {
  kind: string;
  rows: ReadoutRow[];
  notes: { tone: Tone; text: string }[];
};

/** Splits on `separator` where it is not backslash-escaped, removing the escapes. */
export function splitEscaped(text: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? '';
    if (character === '\\' && index + 1 < text.length) {
      current += text[index + 1] ?? '';
      index += 1;
    } else if (character === separator) {
      parts.push(current);
      current = '';
    } else current += character;
  }
  parts.push(current);
  return parts;
}

/** Key:value pairs of a WIFI: or MECARD: body. Keys are upper-cased; the first of each wins. */
function keyValues(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of splitEscaped(body, ';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const key = part.slice(0, colon).toUpperCase();
    if (!map.has(key)) map.set(key, part.slice(colon + 1));
  }
  return map;
}

function row(
  label: string,
  value: string | undefined,
  extra: Partial<ReadoutRow> = {},
): ReadoutRow[] {
  return value ? [{ label, value, ...extra }] : [];
}

function wifi(body: string): Decoded {
  const fields = keyValues(body);
  const type = fields.get('T') ?? '';
  const open = type === '' || type.toLowerCase() === 'nopass';
  return {
    kind: s.kindWifi,
    rows: [
      ...row(s.network, fields.get('S'), { copy: true }),
      { label: s.security, value: open ? s.openNetwork : type },
      ...row(s.password, open ? undefined : fields.get('P'), { mono: true, copy: true }),
      ...row(s.hidden, fields.get('H')?.toLowerCase() === 'true' ? s.yes : undefined),
    ],
    notes: [],
  };
}

function unescapeVcard(value: string): string {
  return value.replace(/\\([\\,;nN])/g, (_, character: string) =>
    character === 'n' || character === 'N' ? '\n' : character,
  );
}

/** The properties of a vCard (any version), unfolded, by upper-case name, in order. */
export function vcardProperties(text: string): [string, string][] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const properties: [string, string][] = [];
  for (const line of unfolded.split(/\r?\n|\r/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = (line.slice(0, colon).split(';')[0] ?? '').replace(/^[^.]*\./, '').toUpperCase();
    properties.push([name, line.slice(colon + 1)]);
  }
  return properties;
}

function contact(text: string): Decoded {
  const properties = vcardProperties(text);
  const all = (name: string) =>
    properties.filter(([key]) => key === name).map(([, value]) => value);
  const first = (name: string) => all(name)[0];
  const nameParts = splitEscaped(first('N') ?? '', ';');
  const fallbackName = [nameParts[1], nameParts[0]].filter(Boolean).join(' ');
  const address = first('ADR');
  const addressText = address
    ? splitEscaped(address, ';')
        .map((part) => part.trim())
        .filter(Boolean)
        .join(', ')
    : undefined;
  return {
    kind: s.kindContact,
    rows: [
      ...row(s.name, first('FN') ? unescapeVcard(first('FN') ?? '') : fallbackName || undefined),
      ...row(
        s.organization,
        first('ORG') ? splitEscaped(first('ORG') ?? '', ';').join(', ') : undefined,
      ),
      ...row(s.jobTitle, first('TITLE') ? unescapeVcard(first('TITLE') ?? '') : undefined),
      ...all('TEL').map((value) => ({ label: s.phone, value, copy: true })),
      ...all('EMAIL').map((value) => ({ label: s.email, value, copy: true })),
      ...all('URL').map((value) => ({ label: s.website, value: unescapeVcard(value), copy: true })),
      ...row(s.address, addressText),
      ...row(s.note, first('NOTE') ? unescapeVcard(first('NOTE') ?? '') : undefined),
    ],
    notes: [],
  };
}

function mecard(body: string): Decoded {
  const fields = keyValues(body);
  const [last = '', firstName = ''] = (fields.get('N') ?? '').split(',');
  return {
    kind: s.kindContact,
    rows: [
      ...row(s.name, [firstName, last].filter(Boolean).join(' ') || undefined),
      ...row(s.phone, fields.get('TEL'), { copy: true }),
      ...row(s.email, fields.get('EMAIL'), { copy: true }),
      ...row(s.website, fields.get('URL'), { copy: true }),
      ...row(s.address, fields.get('ADR')),
      ...row(s.note, fields.get('NOTE')),
    ],
    notes: [],
  };
}

function decodePart(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function webLink(text: string): Decoded {
  const notes: Decoded['notes'] = [{ tone: 'info', text: s.notOpened }];
  let host: string | undefined;
  try {
    const url = new URL(text);
    host = url.host;
    if (url.protocol === 'http:') notes.push({ tone: 'warn', text: s.plainHttp });
    if (url.hostname.split('.').some((label) => label.startsWith('xn--'))) {
      notes.push({ tone: 'warn', text: s.lookalike(url.hostname) });
    }
    if (url.username || url.password) notes.push({ tone: 'danger', text: s.userInfo(url.host) });
  } catch {
    host = undefined;
  }
  return {
    kind: s.kindLink,
    rows: [{ label: s.link, value: text, mono: true, copy: true }, ...row(s.site, host)],
    notes,
  };
}

function email(rest: string): Decoded {
  const [address = '', query = ''] = rest.split(/\?(.*)/s);
  const params = new URLSearchParams(query);
  return {
    kind: s.kindEmail,
    rows: [
      ...row(s.to, decodePart(address), { copy: true }),
      ...row(s.subject, params.get('subject') ?? undefined),
      ...row(s.body, params.get('body') ?? undefined),
    ],
    notes: [],
  };
}

function sms(text: string): Decoded {
  let number: string;
  let message: string | undefined;
  if (/^smsto:/i.test(text)) {
    const [to = '', ...rest] = text.slice(6).split(':');
    number = to;
    message = rest.join(':') || undefined;
  } else {
    const [to = '', query = ''] = text.slice(4).split(/\?(.*)/s);
    number = to;
    message = new URLSearchParams(query).get('body') ?? undefined;
  }
  return {
    kind: s.kindSms,
    rows: [...row(s.number, decodePart(number), { copy: true }), ...row(s.body, message)],
    notes: [],
  };
}

function geo(rest: string): Decoded {
  const [latitude, longitude] = (rest.split(/[;?]/)[0] ?? '').split(',');
  return {
    kind: s.kindLocation,
    rows: [
      ...row(s.latitude, latitude?.trim(), { mono: true }),
      ...row(s.longitude, longitude?.trim(), { mono: true }),
    ],
    notes: [],
  };
}

function otp(text: string): Decoded {
  let issuer: string | undefined;
  let account: string | undefined;
  try {
    const url = new URL(text);
    const label = decodePart(url.pathname.replace(/^\/+/, ''));
    const colon = label.indexOf(':');
    account = colon >= 0 ? label.slice(colon + 1) : label;
    issuer = url.searchParams.get('issuer') ?? (colon >= 0 ? label.slice(0, colon) : undefined);
  } catch {
    // An unparseable key still gets the warning; the raw text is shown below.
  }
  return {
    kind: s.kindOtp,
    rows: [...row(s.issuer, issuer || undefined), ...row(s.account, account || undefined)],
    notes: [{ tone: 'danger', text: s.otpSecret }],
  };
}

/** Works out what a QR code's text is and pulls out its parts. Never follows or opens anything. */
export function classifyPayload(text: string): Decoded {
  const trimmed = text.trim();
  if (/^WIFI:/i.test(trimmed)) return wifi(trimmed.slice(5));
  if (/^BEGIN:VCARD/i.test(trimmed)) return contact(trimmed);
  if (/^MECARD:/i.test(trimmed)) return mecard(trimmed.slice(7));
  if (/^https?:\/\//i.test(trimmed)) return webLink(trimmed);
  if (/^mailto:/i.test(trimmed)) return email(trimmed.slice(7));
  if (/^tel:/i.test(trimmed)) {
    return {
      kind: s.kindPhone,
      rows: row(s.number, decodePart(trimmed.slice(4)), { copy: true }),
      notes: [],
    };
  }
  if (/^sms(to)?:/i.test(trimmed)) return sms(trimmed);
  if (/^geo:/i.test(trimmed)) return geo(trimmed.slice(4));
  if (/^otpauth:\/\//i.test(trimmed)) return otp(trimmed);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)?.[1];
  // "Note: hello" is text; an address has no spaces in it.
  if (scheme && scheme.length > 1 && !/\s/.test(trimmed)) {
    return {
      kind: s.kindOtherLink,
      rows: [
        { label: s.scheme, value: scheme.toLowerCase(), mono: true },
        { label: s.link, value: trimmed, mono: true, copy: true },
      ],
      notes: [{ tone: 'danger', text: s.otherScheme(scheme.toLowerCase()) }],
    };
  }
  return { kind: s.kindText, rows: [], notes: [] };
}

function sectionsFor(text: string, decoded: Decoded, title?: string): ReadoutSection[] {
  const sections: ReadoutSection[] = [];
  const rows = [...decoded.rows, { label: s.characters, value: String(charCount(text)) }];
  sections.push({ kind: 'rows', title, rows });
  for (const note of decoded.notes) sections.push({ kind: 'note', ...note });
  sections.push({ kind: 'code', title: s.rawContents, text, wrap: true });
  return sections;
}

/** The readout for the codes found in one picture, in the order the reader returned them. */
export function scanReadout(texts: readonly string[]): Readout {
  const decoded = texts.map((text) => classifyPayload(text));
  if (texts.length === 1) {
    const only = decoded[0] as Decoded;
    return {
      summary: { tone: 'ok', text: s.found(only.kind) },
      sections: sectionsFor(texts[0] ?? '', only),
    };
  }
  return {
    summary: { tone: 'ok', text: s.foundMany(texts.length) },
    sections: texts.flatMap((text, index) =>
      sectionsFor(
        text,
        decoded[index] as Decoded,
        s.codeOf(index + 1, texts.length, (decoded[index] as Decoded).kind),
      ),
    ),
  };
}

/** Distinct texts, in order: a detector can report the same code twice. */
export function distinct(texts: readonly string[]): string[] {
  return [...new Set(texts.filter((text) => text !== ''))];
}

/** Sizes to try, largest first: small codes in big photos need detail, big codes read faster small. */
export function scanSizes(width: number, height: number): number[] {
  const longest = Math.max(width, height);
  const sizes = [Math.min(longest, 1600)];
  if (longest > 800 && (sizes[0] ?? 0) > 800) sizes.push(800);
  return sizes;
}
