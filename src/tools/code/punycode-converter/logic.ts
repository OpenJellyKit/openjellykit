import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

type Punycode = { encode(input: string): string; decode(input: string): string };

// The package path, never bare 'punycode': under Node that name is the built-in module.
const loadPunycode = lazyLib(async (): Promise<Punycode> => {
  const { default: punycode } = await import('punycode/punycode.js');
  return punycode;
});

/** DNS limits, counted in octets of the ASCII (xn--) form. */
export const MAX_LABEL_OCTETS = 63;
export const MAX_NAME_OCTETS = 253;
const MAX_ISSUES_SHOWN = 6;

// The full stop and the three Unicode full stops that IDNA treats as label separators.
const SEPARATOR = /[.。．｡]/;
const ASCII_ONLY = /^[\x00-\x7f]*$/;
// What an ASCII label may hold: letters, digits, hyphens, and the underscore of service names (_dmarc).
const ASCII_LABEL_CHAR = /^[a-z0-9_-]$/i;
// Controls, surrogates and spaces of any script never belong in a label.
const NEVER_IN_LABEL = /[\p{Cc}\p{Cs}\p{Z}]/u;
const ACE_PREFIX = 'xn--';

export type Direction = Options['direction'];

/** A line that could not be converted, or a name DNS would refuse. */
export type Issue = { line: number; message: string; blocking: boolean };

export type LineResult = { text: string; changed: boolean; issues: Issue[] };

/** The parts of a line: what comes before the host, the host, and what follows it. */
export type HostParts = { before: string; host: string; after: string };

/**
 * Finds the host in a line: the whole line for a bare name, the host of a web
 * address (after the scheme, any user name and before any port or path), or
 * the domain of an e-mail address. Everything else is kept exactly as written.
 */
export function splitHost(line: string): HostParts {
  const scheme = /^(?:[a-z][a-z0-9+.-]*:\/\/|mailto:)/i.exec(line);
  const start = scheme ? scheme[0].length : 0;
  const rest = line.slice(start);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  const tail = authorityEnd === -1 ? '' : rest.slice(authorityEnd);
  const at = authority.lastIndexOf('@');
  const user = authority.slice(0, at + 1);
  const hostPort = authority.slice(at + 1);
  // A bracketed IPv6 literal is not a domain name: the whole authority stays as written.
  const port = hostPort.startsWith('[') ? null : /:\d*$/.exec(hostPort);
  const host = hostPort.startsWith('[') ? '' : port ? hostPort.slice(0, port.index) : hostPort;
  const before = line.slice(0, start) + user;
  const after = (hostPort.startsWith('[') ? hostPort : (port?.[0] ?? '')) + tail;
  return { before, host, after };
}

function firstBadChar(label: string): string | undefined {
  return Array.from(label).find((char) =>
    ASCII_ONLY.test(char) ? !ASCII_LABEL_CHAR.test(char) : NEVER_IN_LABEL.test(char),
  );
}

/** Decodes the part after "xn--", or returns undefined when it is not canonical Punycode for a non-ASCII label. */
function decodeAce(label: string, punycode: Punycode): string | 'ascii' | undefined {
  const body = label.slice(ACE_PREFIX.length).toLowerCase();
  let decoded: string;
  try {
    decoded = punycode.decode(body);
  } catch {
    return undefined;
  }
  // Decoding is lenient; only an exact round trip proves the label is what an encoder writes.
  if (body === '' || punycode.encode(decoded) !== body) return undefined;
  return ASCII_ONLY.test(decoded) ? 'ascii' : decoded;
}

/** Converts one line in the given direction. Blank lines come back empty. */
export function convertLine(
  raw: string,
  lineNumber: number,
  direction: Direction,
  punycode: Punycode,
): LineResult {
  const line = raw.trim();
  if (line === '') return { text: '', changed: false, issues: [] };
  const unchanged = (issue: Issue): LineResult => ({ text: line, changed: false, issues: [issue] });
  const { before, host, after } = splitHost(line);
  if (host === '') return { text: line, changed: false, issues: [] };

  const labels = host.split(SEPARATOR);
  // A trailing dot names the DNS root; it is kept.
  const rooted = labels.length > 1 && labels[labels.length - 1] === '';
  if (rooted) labels.pop();
  if (labels.some((label) => label === '')) {
    return unchanged({ line: lineNumber, message: s.emptyLabel(lineNumber), blocking: true });
  }

  const out: string[] = [];
  const ascii: string[] = [];
  for (const [index, label] of labels.entries()) {
    // Punycode takes time quadratic in a label's length, and no label longer than a whole name
    // can be valid, so a long pasted line is refused rather than left to freeze the page.
    const length = Array.from(label).length;
    if (length > MAX_NAME_OCTETS) {
      return unchanged({
        line: lineNumber,
        message: s.labelFarTooLong(lineNumber, length),
        blocking: true,
      });
    }
    const isAce = label.toLowerCase().startsWith(ACE_PREFIX);
    if (isAce) {
      const bad = firstBadChar(label);
      const decoded = bad === undefined ? decodeAce(label, punycode) : undefined;
      if (decoded === undefined) {
        return unchanged({
          line: lineNumber,
          message: s.invalidPunycode(lineNumber, label),
          blocking: true,
        });
      }
      if (firstBadChar(decoded) !== undefined) {
        return unchanged({
          line: lineNumber,
          message: s.notALabel(lineNumber, label),
          blocking: true,
        });
      }
      if (decoded === 'ascii') {
        return unchanged({
          line: lineNumber,
          message: s.notInternational(lineNumber, label),
          blocking: true,
        });
      }
      const lower = label.toLowerCase();
      ascii.push(lower);
      out.push(direction === 'to-unicode' ? decoded : lower);
      continue;
    }
    if (ASCII_ONLY.test(label)) {
      const bad = firstBadChar(label);
      // A wildcard, as in certificates and DNS records, may stand only as the leftmost label.
      const wildcard = label === '*' && index === 0 && labels.length > 1;
      if (bad !== undefined && !wildcard) {
        return unchanged({
          line: lineNumber,
          message: s.badCharacter(lineNumber, bad),
          blocking: true,
        });
      }
      ascii.push(label.toLowerCase());
      out.push(direction === 'to-ascii' ? label.toLowerCase() : label);
      continue;
    }
    // Lower case first, then NFC, so that a capital with an accent ends up composed.
    const normalised = label.toLowerCase().normalize('NFC');
    const bad = firstBadChar(normalised);
    if (bad !== undefined) {
      return unchanged({
        line: lineNumber,
        message: s.badCharacter(lineNumber, bad),
        blocking: true,
      });
    }
    const encoded = ACE_PREFIX + punycode.encode(normalised);
    ascii.push(encoded);
    out.push(direction === 'to-ascii' ? encoded : label);
  }

  const issues: Issue[] = [];
  for (const label of ascii) {
    if (label.length > MAX_LABEL_OCTETS) {
      issues.push({
        line: lineNumber,
        message: s.labelTooLong(lineNumber, label, label.length),
        blocking: false,
      });
    }
  }
  const nameLength = ascii.join('.').length;
  if (nameLength > MAX_NAME_OCTETS) {
    issues.push({
      line: lineNumber,
      message: s.nameTooLong(lineNumber, nameLength),
      blocking: false,
    });
  }

  const text = before + out.join('.') + (rooted ? '.' : '') + after;
  return { text, changed: text !== line, issues };
}

export type ConversionResult = {
  output: string;
  converted: number;
  unchanged: number;
  issues: Issue[];
};

/** Converts every line of `input`, one domain name (or address) per line. */
export async function convertNames(input: string, options: Options): Promise<ConversionResult> {
  const punycode = await loadPunycode();
  const lines = input.split(/\r\n|\r|\n/);
  // Trailing blank lines say nothing; drop them so the output does not grow a tail.
  while (lines.length > 0 && lines[lines.length - 1]?.trim() === '') lines.pop();
  let converted = 0;
  let unchanged = 0;
  const issues: Issue[] = [];
  const output = lines.map((line, index) => {
    const result = convertLine(line, index + 1, options.direction, punycode);
    if (result.text !== '') {
      if (result.changed) converted++;
      else if (!result.issues.some((issue) => issue.blocking)) unchanged++;
    }
    issues.push(...result.issues);
    return result.text;
  });
  return { output: output.join('\n'), converted, unchanged, issues };
}

/** The remark shown under the panes: the counts, then the first few problems. */
export function describeResult(result: ConversionResult): { tone: 'ok' | 'warn'; text: string } {
  const parts = [s.summary(result.converted, result.unchanged)];
  for (const issue of result.issues.slice(0, MAX_ISSUES_SHOWN)) parts.push(issue.message);
  if (result.issues.length > MAX_ISSUES_SHOWN) {
    parts.push(s.andMore(result.issues.length - MAX_ISSUES_SHOWN));
  }
  return { tone: result.issues.length > 0 ? 'warn' : 'ok', text: parts.join(' ') };
}
