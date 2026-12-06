/**
 * Client-side fuzzy search over tool metadata. Pure and dependency-free.
 *
 * Ranking, strongest signal first: the whole query matching the title, words of
 * the title, a tool's keywords, its id, then its description. Every word typed
 * has to match something (after dropping filler words), allowing for prefixes,
 * one or two typos, and site-wide synonyms ("picture" finds image tools).
 *
 * "X to Y" is read as a conversion when both ends name a file kind ("mp4 to
 * mp3", "jpg 2 png", "heic into jpg"): tools that take X and make Y go first.
 * Equally good matches are ordered by how much each tool is used, and a preset
 * sits below the tool it presets unless the query names both ends. When no tool
 * matches every word, `answer` falls back to the best matches with one word
 * dropped, so a search never ends empty-handed.
 */

export type SearchDoc = {
  /** `category/slug` */
  id: string;
  title: string;
  description: string;
  keywords: string[];
  /** Kind ids (as in `@/lib/file-kinds`) of the files the tool takes. */
  accepts?: readonly string[];
  /** Kind ids of the files the tool makes. */
  produces?: readonly string[];
  /** True when the tool's job is to turn one kind of file into another. */
  converts?: boolean;
  /** For a preset: the id of the tool it opens with different options. */
  host?: string;
};

/** One row of the file-kind table, reduced to what words can name. */
export type KindWords = { id: string; family: string; extensions: readonly string[] };

export type SearchOptions = {
  /** Tool ids, most used first. Breaks ties between equally good matches. */
  popularity?: readonly string[];
  /** The file-kind table, for reading "X to Y". */
  kinds?: readonly KindWords[];
};

export type SearchHit<D extends SearchDoc = SearchDoc> = { doc: D; score: number };

/** A query read as "turn this kind of file into that one". */
export type Conversion = { from: string; to: string };

export type SearchAnswer<D extends SearchDoc = SearchDoc> = {
  /** Best first. Every hit, uncut: the caller decides how many to show. */
  hits: SearchHit<D>[];
  /** False when no tool matched every word and `hits` are the closest matches. */
  exact: boolean;
  /** The words that had to match, after filler was dropped and conversions read. */
  words: string[];
  conversion: Conversion | null;
};

const FILLER = new Set([
  'a',
  'an',
  'the',
  'to',
  'for',
  'of',
  'and',
  'in',
  'on',
  'with',
  'my',
  'online',
  'free',
  'tool',
  'tools',
  'how',
  'many',
  'do',
  'i',
  'can',
  'make',
  'need',
  'want',
  'get',
  'me',
  'please',
  'into',
  'from',
]);

/** Words that join the two ends of a conversion. "2" only counts between two kinds. */
const CONNECTORS = new Set(['to', '2', 'into']);

/**
 * Words that ask for a conversion without saying what it is. A tool that does
 * the conversion asked for need not contain them.
 */
const CONVERSION_WORDS = new Set([
  'convert',
  'converter',
  'conversion',
  'change',
  'turn',
  'save',
  'export',
  'transform',
  'file',
  'files',
  'format',
]);

/**
 * Everyday names for a family of file kinds. The family names themselves
 * ("image", "video", "document") come from the kind table.
 */
const FAMILY_WORDS: Readonly<Record<string, string>> = {
  picture: 'image',
  photo: 'image',
  pic: 'image',
  img: 'image',
  screenshot: 'image',
  movie: 'video',
  sound: 'audio',
  music: 'audio',
  song: 'audio',
  word: 'document',
  excel: 'sheet',
  spreadsheet: 'sheet',
  powerpoint: 'slides',
};

/** Lowercases, strips accents and reduces punctuation to single spaces. */
export function normalise(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenize(text: string): string[] {
  const clean = normalise(text);
  return clean ? clean.split(' ') : [];
}

/**
 * Optimal string alignment distance (insert, delete, substitute, swap adjacent),
 * abandoning early once the result must exceed `max`. Returns `max + 1` then.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  // Three rows, reused from call to call: this runs for many words on every key typed.
  const width = b.length + 1;
  if (rows[0].length < width)
    rows = [new Int32Array(width), new Int32Array(width), new Int32Array(width)];
  let [previous2, previous, current] = rows;
  for (let j = 0; j < width; j += 1) previous[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    let rowMin = i;
    const char = a.charCodeAt(i - 1);
    const before = i > 1 ? a.charCodeAt(i - 2) : -1;
    for (let j = 1; j <= b.length; j += 1) {
      const other = b.charCodeAt(j - 1);
      let value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (char === other ? 0 : 1),
      );
      if (i > 1 && j > 1 && char === b.charCodeAt(j - 2) && before === other) {
        value = Math.min(value, (previous2[j - 2] ?? 0) + 1);
      }
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return max + 1;
    [previous2, previous, current] = [previous, current, previous2];
  }
  const distance = previous[b.length] ?? max + 1;
  return distance > max ? max + 1 : distance;
}

let rows: [Int32Array, Int32Array, Int32Array] = [
  new Int32Array(32),
  new Int32Array(32),
  new Int32Array(32),
];

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0;
  for (const char of haystack) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return false;
}

/** "pfd" and "pdf": the same letters with one neighbouring pair swapped. */
export function isAdjacentSwap(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false;
  let first = -1;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) {
      first = index;
      break;
    }
  }
  return (
    first >= 0 &&
    a[first] === b[first + 1] &&
    a[first + 1] === b[first] &&
    a.slice(first + 2) === b.slice(first + 2)
  );
}

type Weights = { exact: number; prefix: number; inner: number; fuzzy: number };

const TITLE: Weights = { exact: 100, prefix: 82, inner: 46, fuzzy: 38 };
const KEYWORD: Weights = { exact: 72, prefix: 56, inner: 30, fuzzy: 26 };
const ID: Weights = { exact: 50, prefix: 40, inner: 20, fuzzy: 0 };
const DESCRIPTION: Weights = { exact: 20, prefix: 14, inner: 0, fuzzy: 0 };

/** A tool that takes X and makes exactly Y. */
const CONVERTS_EXACTLY = 160;
/** A tool that takes X and makes Y's family (WAV when MP3 was asked for). */
const CONVERTS_TO_FAMILY = 90;

function matchWords(token: string, words: readonly string[], weights: Weights): number {
  let best = 0;
  for (const word of words) {
    if (word === token) return weights.exact;
    if (word.startsWith(token)) {
      best = Math.max(best, weights.prefix - Math.min(8, word.length - token.length));
    } else if (weights.inner > 0 && token.length >= 2 && word.includes(token)) {
      best = Math.max(best, weights.inner);
    } else if (weights.fuzzy > 0 && token.length >= 3) {
      if (token.length === 3 && isAdjacentSwap(token, word)) {
        best = Math.max(best, weights.fuzzy);
      } else if (word[0] === token[0]) {
        const allowed = token.length >= 7 ? 2 : 1;
        if (token.length >= 4 && editDistance(token, word, allowed) <= allowed) {
          best = Math.max(best, weights.fuzzy);
        } else if (word.length <= token.length + 2 && isSubsequence(token, word)) {
          best = Math.max(best, weights.fuzzy - 6);
        }
      }
    }
  }
  return best;
}

type Prepared<D extends SearchDoc> = {
  doc: D;
  /** Position in the searcher's list: where its scores are kept (see `memoFor`). */
  index: number;
  title: string;
  titleCompact: string;
  titleWords: string[];
  titleLength: number;
  keywordPhrases: string[];
  keywordWords: string[];
  idWords: string[];
  descriptionWords: string[];
  initials: string;
  accepts: ReadonlySet<string>;
  produces: ReadonlySet<string>;
  rank: number;
};

/** Strips a plural ending, so "documents" finds "document" and "boxes" finds "box". */
export function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(?:ss|us|is)$/.test(word))
    return word.slice(0, -1);
  return word;
}

/** The words plus their singular forms, without duplicates. */
function withSingulars(words: readonly string[]): string[] {
  return [...new Set([...words, ...words.map(singular)])];
}

/** Normalises each word of a phrase to its singular form so "combine document" matches "combine documents". */
function singularPhrase(phrase: string): string {
  return phrase.split(' ').map(singular).join(' ');
}

function prepare<D extends SearchDoc>(doc: D, rank: number, index: number): Prepared<D> {
  const titleWords = tokenize(doc.title);
  const rawKeywordPhrases = doc.keywords.map(normalise).filter(Boolean);
  const keywordPhrases = [
    ...new Set([...rawKeywordPhrases, ...rawKeywordPhrases.map(singularPhrase)]),
  ];
  return {
    doc,
    index,
    title: titleWords.join(' '),
    titleCompact: titleWords.join(''),
    titleWords: withSingulars(titleWords),
    titleLength: titleWords.length,
    keywordPhrases,
    keywordWords: withSingulars(rawKeywordPhrases.flatMap((phrase) => phrase.split(' '))),
    idWords: tokenize(doc.id),
    descriptionWords: withSingulars(tokenize(doc.description)),
    initials: titleWords.map((word) => word[0] ?? '').join(''),
    accepts: new Set(doc.accepts ?? []),
    produces: new Set(doc.produces ?? []),
    rank,
  };
}

/** Scores a query word, also trying its singular form ("pdfs" -> "pdf"). */
function scoreToken<D extends SearchDoc>(token: string, entry: Prepared<D>): number {
  const direct = scoreWord(token, entry);
  const base = singular(token);
  return base === token ? direct : Math.max(direct, scoreWord(base, entry) * 0.95);
}

function scoreWord<D extends SearchDoc>(token: string, entry: Prepared<D>): number {
  let best = Math.max(
    matchWords(token, entry.titleWords, TITLE),
    matchWords(token, entry.keywordWords, KEYWORD),
    matchWords(token, entry.idWords, ID),
    matchWords(token, entry.descriptionWords, DESCRIPTION),
  );
  // "jsonformatter", "base64encode": the title typed without spaces.
  if (best < TITLE.inner && token.length >= 4 && entry.titleCompact.includes(token)) {
    best = TITLE.inner;
  }
  return best;
}

/**
 * A word of the query. `kind` marks an end of a conversion; a `soft` word adds
 * to a match but never rules a tool out ("count", read from "how many").
 */
type QueryWord = { word: string; kind: boolean; soft: boolean };

type ParsedQuery = { phrase: string; words: QueryWord[]; conversion: Conversion | null };

/** Resolves words like "jpg", "video" or "word" to the kind ids they name. */
export type KindLookup = (word: string) => ReadonlySet<string> | undefined;

export function createKindLookup(kinds: readonly KindWords[]): KindLookup {
  const byWord = new Map<string, Set<string>>();
  const add = (word: string, id: string) => {
    const ids = byWord.get(word) ?? new Set<string>();
    ids.add(id);
    byWord.set(word, ids);
  };
  for (const kind of kinds) {
    for (const extension of kind.extensions) add(extension, kind.id);
    add(kind.family, kind.id);
  }
  for (const [word, family] of Object.entries(FAMILY_WORDS)) {
    for (const kind of kinds) if (kind.family === family) add(word, kind.id);
  }
  return (word) => byWord.get(word) ?? byWord.get(singular(word));
}

/** Splits "jpg2png" into its two ends when both are kinds. */
function splitJoined(word: string, lookup: KindLookup): [string, string] | null {
  for (let index = word.indexOf('2'); index > 0; index = word.indexOf('2', index + 1)) {
    const from = word.slice(0, index);
    const to = word.slice(index + 1);
    if (to && lookup(from) && lookup(to)) return [from, to];
  }
  return null;
}

export function parseQuery(query: string, lookup: KindLookup): ParsedQuery {
  const raw = normalise(query);
  const all = raw ? raw.split(' ') : [];
  const words: string[] = [];
  for (const word of all) {
    const joined = word.includes('2') ? splitJoined(word, lookup) : null;
    if (joined) words.push(joined[0], 'to', joined[1]);
    else words.push(word);
  }

  let conversion: Conversion | null = null;
  for (let index = 1; index < words.length - 1; index += 1) {
    const from = words[index - 1] ?? '';
    const to = words[index + 1] ?? '';
    if (CONNECTORS.has(words[index] ?? '') && lookup(from) && lookup(to)) {
      words[index] = 'to';
      conversion = { from, to };
      break;
    }
  }

  const parsed: QueryWord[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? '';
    if (word === 'how' && words[index + 1] === 'many') {
      parsed.push({ word: 'count', kind: false, soft: true });
      index += 1;
    } else if (!FILLER.has(word)) {
      const kind = conversion !== null && (word === conversion.from || word === conversion.to);
      parsed.push({ word, kind, soft: false });
    }
  }
  const required = parsed.filter((entry) => !entry.soft);
  const fallback = words.map((word) => ({ word, kind: false, soft: false }));
  return {
    phrase: words.join(' '),
    words: required.length > 0 ? parsed : fallback,
    conversion,
  };
}

export type Searcher<D extends SearchDoc> = ((query: string, limit?: number) => SearchHit<D>[]) & {
  /** Every hit for `query`, or the closest matches when none matches every word. */
  answer(query: string): SearchAnswer<D>;
  /** The kind ids a word names, from the file-kind table the searcher was given. */
  kinds: KindLookup;
  /** Every document id, in the order given. */
  ids: readonly string[];
};

/**
 * Builds a search function over `docs`. `synonymGroups` are sets of words that
 * should be treated as near-equivalent.
 */
export function createSearcher<D extends SearchDoc>(
  docs: readonly D[],
  synonymGroups: readonly (readonly string[])[] = [],
  options: SearchOptions = {},
): Searcher<D> {
  const ranks = new Map((options.popularity ?? []).map((id, index) => [id, index]));
  const prepared = docs.map((doc, index) => prepare(doc, ranks.get(doc.id) ?? Infinity, index));
  const lookup = createKindLookup(options.kinds ?? []);
  const familyOf = new Map((options.kinds ?? []).map((kind) => [kind.id, kind.family]));
  const synonyms = new Map<string, Set<string>>();
  for (const group of synonymGroups) {
    for (const word of group) {
      const others = synonyms.get(word) ?? new Set<string>();
      for (const other of group) if (other !== word) others.add(other);
      synonyms.set(word, others);
    }
  }

  function conversionScore(entry: Prepared<D>, conversion: Conversion | null): number {
    if (!conversion || !entry.doc.converts) return 0;
    const from = lookup(conversion.from);
    const to = lookup(conversion.to);
    if (!from || !to || ![...from].some((id) => entry.accepts.has(id))) return 0;
    if ([...to].some((id) => entry.produces.has(id))) return CONVERTS_EXACTLY;
    const families = new Set([...to].map((id) => familyOf.get(id)));
    const madeFamilies = [...entry.produces].map((id) => familyOf.get(id));
    return madeFamilies.some((family) => families.has(family)) ? CONVERTS_TO_FAMILY : 0;
  }

  function wordScore(token: string, entry: Prepared<D>): number {
    let score = scoreToken(token, entry);
    const alternatives = synonyms.get(token) ?? synonyms.get(singular(token));
    if (alternatives && score < TITLE.exact) {
      for (const alternative of alternatives) {
        score = Math.max(score, scoreToken(alternative, entry) * 0.7);
      }
    }
    return score;
  }

  /**
   * What each query word scored against each tool, kept across queries: a query
   * grows a letter at a time, so "compress image" would otherwise score
   * "compress" against every tool again on each key. Filled in as tools are
   * reached (NaN is not scored yet), so a query never does more work than it
   * did without it; the least recently used words are let go.
   */
  type Memo = { score: Float64Array; title: Uint8Array };
  const memos = new Map<string, Memo>();
  const MAX_MEMOS = 32;
  /** Longer queries are pasted text, not typed: scored as before, and not remembered. */
  const MAX_MEMO_WORDS = 8;
  function memoFor(word: string): Memo {
    let memo = memos.get(word);
    if (memo) memos.delete(word);
    else {
      memo = {
        score: new Float64Array(prepared.length).fill(Number.NaN),
        // 0: not checked yet, 1: no title match, 2: a title match.
        title: new Uint8Array(prepared.length),
      };
      if (memos.size >= MAX_MEMOS) {
        const oldest = memos.keys().next();
        if (!oldest.done) memos.delete(oldest.value);
      }
    }
    memos.set(word, memo);
    return memo;
  }

  function scoreOf(word: string, entry: Prepared<D>, memo: Memo | undefined): number {
    if (!memo) return wordScore(word, entry);
    let score = memo.score[entry.index] ?? Number.NaN;
    if (Number.isNaN(score)) {
      score = wordScore(word, entry);
      memo.score[entry.index] = score;
    }
    return score;
  }

  function inTitle(word: string, entry: Prepared<D>, memo: Memo | undefined): boolean {
    if (!memo) return matchWords(word, entry.titleWords, TITLE) >= TITLE.fuzzy;
    let known = memo.title[entry.index];
    if (known === 0) {
      known = matchWords(word, entry.titleWords, TITLE) >= TITLE.fuzzy ? 2 : 1;
      memo.title[entry.index] = known;
    }
    return known === 2;
  }

  /**
   * Scores `entries` against `words`; `skip` is a word index treated as
   * optional. `missed`, when given, records the first word each tool missed.
   */
  function run(
    parsed: ParsedQuery,
    skip: number,
    entries: readonly Prepared<D>[] = prepared,
    missed?: Map<number, Prepared<D>[]>,
  ): SearchHit<D>[] {
    const { phrase, words, conversion } = parsed;
    const phraseSingular = singularPhrase(phrase);
    const counted = words.filter((word, index) => !word.soft && index !== skip);
    const multiWord = counted.length >= 2;
    const wordMemos =
      words.length <= MAX_MEMO_WORDS ? words.map((word) => memoFor(word.word)) : null;
    const hits: SearchHit<D>[] = [];
    for (const entry of entries) {
      const converts = conversionScore(entry, conversion);
      let total = converts;
      let matchedAll = true;
      let titleMatches = 0;
      for (let index = 0; index < words.length; index += 1) {
        const query = words[index];
        if (!query) continue;
        const memo = wordMemos?.[index];
        const score = scoreOf(query.word, entry, memo);
        if (!query.soft && inTitle(query.word, entry, memo)) titleMatches += 1;
        if (score > 0) {
          total += score;
          continue;
        }
        const excused =
          query.soft ||
          index === skip ||
          (converts > 0 && (query.kind || CONVERSION_WORDS.has(query.word)));
        if (!excused) {
          matchedAll = false;
          const list = missed?.get(index);
          if (list) list.push(entry);
          else missed?.set(index, [entry]);
          break;
        }
      }
      if (!matchedAll || total <= 0) continue;

      if (entry.title === phrase) total += 220;
      else if (multiWord && entry.title.startsWith(phrase)) {
        // Scale prefix bonus by how much of the title the query covers so a
        // 7-word composite title ("Combine PDF and Images into One PDF") does
        // not outrank a focused tool whose exact keyword is "combine pdf".
        total += Math.round(90 * Math.min(1, counted.length / Math.max(1, entry.titleLength)));
      } else if (multiWord && entry.title.includes(phrase)) total += 45;
      if (
        multiWord &&
        (entry.keywordPhrases.includes(phrase) || entry.keywordPhrases.includes(phraseSingular))
      ) {
        total += 95;
      }
      if (counted.length > 0 && titleMatches >= counted.length) total += 30;
      if (counted.length === 1 && phrase.length >= 2 && entry.initials === phrase) total += 60;

      hits.push({ doc: entry.doc, score: total });
    }
    return hits;
  }

  const byId = new Map(prepared.map((entry) => [entry.doc.id, entry]));

  /**
   * A preset sits just below its host, unless the query names both ends of a
   * conversion: then "png to jpg" may well be the preset itself. The host
   * rises to meet a better-matching preset rather than the preset sinking, so
   * an exact title never ends up below unrelated tools.
   */
  function presetsBelowHosts(hits: SearchHit<D>[], conversion: Conversion | null) {
    if (conversion) return;
    const hosts = new Map(hits.map((hit) => [hit.doc.id, hit]));
    for (const hit of hits) {
      const host = hit.doc.host ? hosts.get(hit.doc.host) : undefined;
      // Equal scores put a tool of its own first (see `order`), so the host leads.
      if (host && hit.score > host.score) host.score = hit.score;
    }
  }

  function order(a: SearchHit<D>, b: SearchHit<D>): number {
    const left = byId.get(a.doc.id);
    const right = byId.get(b.doc.id);
    return (
      b.score - a.score ||
      // At equal strength a tool of its own comes before a preset of another.
      Number(Boolean(a.doc.host)) - Number(Boolean(b.doc.host)) ||
      (left?.rank ?? Infinity) - (right?.rank ?? Infinity) ||
      (left?.titleLength ?? 0) - (right?.titleLength ?? 0) ||
      a.doc.title.localeCompare(b.doc.title)
    );
  }

  function answer(query: string): SearchAnswer<D> {
    const parsed = parseQuery(query, lookup);
    const words = parsed.words.filter((word) => !word.soft).map((word) => word.word);
    if (!parsed.phrase) return { hits: [], exact: true, words, conversion: null };

    const missed = new Map<number, Prepared<D>[]>();
    let hits = run(parsed, -1, prepared, missed);
    let exact = true;
    if (hits.length === 0 && words.length >= 2) {
      // Nothing matches every word: keep the best result of each one-word-short query.
      // Only a tool whose first miss was word `index` can match without it, so
      // a long pasted text costs two passes, not one per word.
      exact = false;
      const best = new Map<string, SearchHit<D>>();
      parsed.words.forEach((word, index) => {
        const candidates = missed.get(index);
        if (word.soft || !candidates) return;
        for (const hit of run(parsed, index, candidates)) {
          const seen = best.get(hit.doc.id);
          if (!seen || seen.score < hit.score) best.set(hit.doc.id, hit);
        }
      });
      hits = [...best.values()];
    }
    presetsBelowHosts(hits, parsed.conversion);
    hits.sort(order);
    return { hits, exact, words, conversion: parsed.conversion };
  }

  const search = (query: string, limit = 24) => {
    const result = answer(query);
    return result.exact ? result.hits.slice(0, limit) : [];
  };
  return Object.assign(search, { answer, kinds: lookup, ids: docs.map((doc) => doc.id) });
}
