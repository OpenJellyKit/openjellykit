/**
 * Finding things in free text and tallying them.
 *
 * The extractor tools (hashtags, mentions, numbers, phone numbers) each have
 * their own idea of what a match is, but they all end the same way: group the
 * matches by a key, count them, put them in an order, and write one per line.
 * That shared end, and the two social scanners, live here.
 */

/** One match: the text to show and the key that decides which matches are the same. */
export type Found = { key: string; text: string };

/** A distinct match with how often it occurred and where it first appeared (0-based). */
export type Tallied = { key: string; text: string; count: number; first: number };

export type TallyOrder = 'appearance' | 'frequency' | 'alpha';

/** Groups matches by key, keeping the first spelling seen, in order of first appearance. */
export function tally(found: readonly Found[]): Tallied[] {
  const byKey = new Map<string, Tallied>();
  found.forEach((item, index) => {
    const seen = byKey.get(item.key);
    if (seen) seen.count += 1;
    else byKey.set(item.key, { key: item.key, text: item.text, count: 1, first: index });
  });
  return [...byKey.values()];
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * Orders a tally. Frequency ties keep the order of first appearance, and
 * alphabetical order ignores case and accents, so the result is the same on
 * every run.
 */
export function orderTally(items: readonly Tallied[], order: TallyOrder): Tallied[] {
  const copy = [...items];
  if (order === 'frequency') copy.sort((a, b) => b.count - a.count || a.first - b.first);
  else if (order === 'alpha')
    copy.sort((a, b) => collator.compare(a.text, b.text) || a.first - b.first);
  else copy.sort((a, b) => a.first - b.first);
  return copy;
}

/** One line per item; with counts, the count follows a tab so the list pastes into a spreadsheet as two columns. */
export function tallyLines(items: readonly Tallied[], withCounts: boolean): string {
  return items.map((item) => (withCounts ? `${item.text}\t${item.count}` : item.text)).join('\n');
}

const HASHTAG = /[#＃]([\p{L}\p{M}\p{N}_‌‍]+)/gu;
// Characters that, right before a #, mean it is not a tag: a word (page#top), an
// HTML entity (&#39;), a path (/#/route) or another tag or mention (##, @#).
const NOT_BEFORE_HASH = /[\p{L}\p{M}\p{N}_&#＃@/]/u;

/** The whole character (surrogate pairs included) before a position, or '' at the start. */
export function codePointBefore(text: string, index: number): string {
  if (index <= 0) return '';
  const low = text.charCodeAt(index - 1);
  if (index >= 2 && low >= 0xdc00 && low <= 0xdfff) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(index - 2, index);
  }
  return text.charAt(index - 1);
}

/** Folds what people treat as the same tag together: case, and composed versus decomposed accents. */
function foldKey(body: string, mergeCase: boolean): string {
  const normal = body.normalize('NFC');
  return mergeCase ? normal.toLowerCase() : normal;
}

/**
 * Hashtags in the order they appear. A tag is # (or the full-width ＃) followed
 * by letters, marks, digits or underscores in any script. A tag made only of
 * digits or underscores (#1, #__) is not a tag, and neither is a # inside a
 * word, an HTML entity or a web address.
 */
export function scanHashtags(text: string, mergeCase: boolean): Found[] {
  const found: Found[] = [];
  for (const match of text.matchAll(HASHTAG)) {
    if (NOT_BEFORE_HASH.test(codePointBefore(text, match.index))) continue;
    // Zero-width joiners belong inside a word, never at its end. Trimmed by hand:
    // /[…]+$/ retries at every joiner of a long run and is quadratic.
    let body = match[1] ?? '';
    let end = body.length;
    while (end > 0 && (body.charAt(end - 1) === '\u200c' || body.charAt(end - 1) === '\u200d'))
      end -= 1;
    body = body.slice(0, end);
    if (!/[\p{L}\p{M}]/u.test(body)) continue;
    found.push({ key: foldKey(body, mergeCase), text: `#${body.normalize('NFC')}` });
  }
  return found;
}

const MENTION =
  /@([\p{L}\p{N}_](?:[\p{L}\p{M}\p{N}_.-]*[\p{L}\p{M}\p{N}_])?)(?:@([\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+))?/gu;
// Right before an @, these mean it is part of an address or a word (name@example.com).
const NOT_BEFORE_AT = /[\p{L}\p{M}\p{N}_.\-+@]/u;

/**
 * @handles in the order they appear. A handle may hold letters, digits,
 * underscores, and dots or hyphens between them; a trailing full stop is
 * punctuation, not part of the handle. A fediverse address (@name@server.social)
 * is kept whole. An e-mail address is not a mention.
 */
export function scanMentions(text: string, mergeCase: boolean): Found[] {
  const found: Found[] = [];
  for (const match of text.matchAll(MENTION)) {
    if (NOT_BEFORE_AT.test(codePointBefore(text, match.index))) continue;
    const after = text.charAt(match.index + match[0].length);
    // "@name@" with no server after it is a broken address, not a mention.
    if (after === '@') continue;
    const handle = match[2] ? `${match[1] ?? ''}@${match[2]}` : (match[1] ?? '');
    found.push({ key: foldKey(handle, mergeCase), text: `@${handle.normalize('NFC')}` });
  }
  return found;
}
