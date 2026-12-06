/**
 * Text extraction engine: pulls email addresses and web links out of free text.
 *
 * Used by the email extractor and its links route. Both scanners walk the
 * text once and never backtrack, so a hostile input (a megabyte without a
 * space, thousands of @ signs) costs the same as an ordinary one. They return
 * what they found in the order found; `arrange` then removes duplicates and
 * sorts. No wording lives here.
 *
 * The hashtag and mention scanners and the shared tally live in `./tally`,
 * re-exported here so every extractor imports from one place.
 */

export * from './tally';

export type Arrangement = {
  /** Keep only the first of each item (emails compared without regard to case). */
  unique: boolean;
  order: 'sorted' | 'appearance';
};

const MAX_LOCAL = 64;
const MAX_DOMAIN = 253;
const LOCAL_CHAR = /[\p{L}\p{N}._%+-]/u;
const DOMAIN_CHAR = /[\p{L}\p{N}.-]/u;
const LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u;
const TOP_LEVEL = /^\p{L}{2,63}$/u;

function charBefore(text: string, index: number): string {
  const code = text.charCodeAt(index - 1);
  // An astral character (most emoji) is two code units; read it whole.
  if (code >= 0xdc00 && code <= 0xdfff && index >= 2) return text.slice(index - 2, index);
  return text.charAt(index - 1);
}

function charAt(text: string, index: number): string {
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff) return text.slice(index, index + 2);
  return text.charAt(index);
}

/** The domain is lower-cased; the part before the @ is kept as written. */
export function findEmails(text: string): string[] {
  const found: string[] = [];
  let resumeAt = 0;
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    let start = at;
    while (start > resumeAt && at - start <= MAX_LOCAL) {
      const previous = charBefore(text, start);
      if (!LOCAL_CHAR.test(previous)) break;
      start -= previous.length;
    }
    let end = at + 1;
    while (end < text.length && end - at <= MAX_DOMAIN + 1) {
      const next = charAt(text, end);
      if (!DOMAIN_CHAR.test(next)) break;
      end += next.length;
    }
    if (at - start > MAX_LOCAL || end - at > MAX_DOMAIN + 1) continue;
    let local = text.slice(start, at);
    // Full stops before an address belong to the sentence: "...write to.me@x" is rare.
    local = local.replace(/^\.+/, '');
    const domain = text
      .slice(at + 1, end)
      .replace(/[.-]+$/, '')
      .toLowerCase();
    if (!local || local.endsWith('.') || local.includes('..')) continue;
    const labels = domain.split('.');
    if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) continue;
    if (!TOP_LEVEL.test(labels[labels.length - 1]!)) continue;
    found.push(`${local}@${domain}`);
    resumeAt = at + 1 + domain.length;
  }
  return found;
}

const URL_START = /\b(?:https?:\/\/|www\.)/giu;
/** Characters that end a link: whitespace, quotes and brackets that cannot appear raw, CJK punctuation. */
const URL_STOP = /[\s<>"`{}|\\^　-〿！（），：；？]/u;
const TRAILING = /^[.,;:!?'"*…]$/u;
const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const HOST = /^[\p{L}\p{N}](?:[\p{L}\p{N}.-]*[\p{L}\p{N}])?(?::\d{1,5})?$/u;

function occurrences(text: string, character: string): number {
  let count = 0;
  for (const piece of text) if (piece === character) count += 1;
  return count;
}

/** Trailing punctuation and unmatched closing brackets belong to the sentence around a link. */
function trimLink(link: string): string {
  // Bracket counts are taken once and updated as characters are dropped, so a
  // link ending in thousands of brackets is not rescanned for each one.
  const excess = new Map<string, number>();
  for (const [closer, opener] of Object.entries(PAIRS)) {
    excess.set(closer, occurrences(link, closer) - occurrences(link, opener));
  }
  let end = link.length;
  while (end > 0) {
    const last = link.charAt(end - 1);
    const unmatched = excess.get(last) ?? 0;
    if (TRAILING.test(last)) {
      end -= 1;
    } else if (unmatched > 0) {
      excess.set(last, unmatched - 1);
      end -= 1;
    } else {
      break;
    }
  }
  return link.slice(0, end);
}

/** Links starting with http://, https:// or www., as written. */
export function findUrls(text: string): string[] {
  const found: string[] = [];
  URL_START.lastIndex = 0;
  for (let match = URL_START.exec(text); match; match = URL_START.exec(text)) {
    let end = match.index + match[0].length;
    while (end < text.length && !URL_STOP.test(text.charAt(end))) end += 1;
    const link = trimLink(text.slice(match.index, end));
    URL_START.lastIndex = end;
    const rest = link.slice(match[0].length);
    const host = /^[^/?#]*/u.exec(rest)?.[0] ?? '';
    const bare = host.includes('@') ? host.slice(host.lastIndexOf('@') + 1) : host;
    if (!HOST.test(bare)) continue;
    if (match[0].toLowerCase() === 'www.' && !bare.includes('.')) continue;
    found.push(link);
  }
  return found;
}

function compare(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left !== right) return left < right ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Removes duplicates and sorts. `caseless` compares items without regard to
 * case when removing duplicates, which suits email addresses but not links,
 * whose paths can be case sensitive.
 */
export function arrange(
  items: readonly string[],
  arrangement: Arrangement,
  caseless = false,
): string[] {
  let result = [...items];
  if (arrangement.unique) {
    const seen = new Set<string>();
    result = result.filter((item) => {
      const key = caseless ? item.toLowerCase() : item;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (arrangement.order === 'sorted') result.sort(compare);
  return result;
}
