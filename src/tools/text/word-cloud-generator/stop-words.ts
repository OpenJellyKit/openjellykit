/*
 * The common English words the cloud leaves out when the option is on.
 *
 * Written for this tool from the closed word classes of English grammar, the
 * classes that carry structure rather than subject matter and to which new
 * words are almost never added. A word is listed only because it belongs to
 * one of the classes below, so anyone can check why it is here. Words that are
 * as often nouns, verbs or adjectives in ordinary text (like, past, near, own,
 * same, further, well) are not listed, even where a grammar also files them
 * under one of these classes: a cloud is about content, and dropping a content
 * word is worse than keeping a function word.
 *
 * Entries are lower case with a straight apostrophe; the text is compared after
 * case folding, with a curly apostrophe made straight.
 */

/** Articles. */
const ARTICLES = ['a', 'an', 'the'];

/** Personal pronouns, subject and object forms. */
const PERSONAL_PRONOUNS = [
  'i',
  'me',
  'you',
  'he',
  'him',
  'she',
  'her',
  'it',
  'we',
  'us',
  'they',
  'them',
];

/** Possessive determiners and possessive pronouns. */
const POSSESSIVES = [
  'my',
  'mine',
  'your',
  'yours',
  'his',
  'her',
  'hers',
  'its',
  'our',
  'ours',
  'their',
  'theirs',
];

/** Reflexive pronouns. */
const REFLEXIVE_PRONOUNS = [
  'myself',
  'yourself',
  'himself',
  'herself',
  'itself',
  'ourselves',
  'yourselves',
  'themselves',
];

/** Demonstratives. */
const DEMONSTRATIVES = ['this', 'that', 'these', 'those'];

/** Interrogative and relative pronouns and adverbs (the wh-words). */
const WH_WORDS = ['who', 'whom', 'whose', 'which', 'what', 'when', 'where', 'why', 'how'];

/** Every form of the verbs be, have and do, which also serve as auxiliaries. */
const AUXILIARIES = [
  'be',
  'am',
  'is',
  'are',
  'was',
  'were',
  'been',
  'being',
  'have',
  'has',
  'had',
  'having',
  'do',
  'does',
  'did',
  'doing',
  'done',
];

/** Modal verbs, and "cannot", which is "can not" written as one word. */
const MODALS = [
  'can',
  'cannot',
  'could',
  'may',
  'might',
  'must',
  'shall',
  'should',
  'will',
  'would',
];

/** Prepositions of one word that are rarely anything else. */
const PREPOSITIONS = [
  'about',
  'above',
  'across',
  'after',
  'against',
  'along',
  'among',
  'around',
  'at',
  'before',
  'behind',
  'below',
  'beneath',
  'beside',
  'between',
  'beyond',
  'by',
  'down',
  'during',
  'for',
  'from',
  'in',
  'into',
  'of',
  'off',
  'on',
  'onto',
  'out',
  'over',
  'through',
  'throughout',
  'to',
  'toward',
  'towards',
  'under',
  'up',
  'upon',
  'via',
  'with',
  'within',
  'without',
];

/** Coordinating and subordinating conjunctions. */
const CONJUNCTIONS = [
  'and',
  'but',
  'or',
  'nor',
  'so',
  'yet',
  'although',
  'though',
  'as',
  'because',
  'if',
  'unless',
  'until',
  'since',
  'than',
  'whether',
  'while',
  'whereas',
  'once',
];

/** Determiners that count or pick out: quantifiers and the like. */
const DETERMINERS = [
  'all',
  'another',
  'any',
  'both',
  'each',
  'either',
  'every',
  'few',
  'many',
  'more',
  'most',
  'much',
  'neither',
  'no',
  'other',
  'several',
  'some',
  'such',
];

/**
 * A handful of adverbs: the negator, the words that point at a place or time,
 * and the words that only adjust another word.
 */
const ADVERBS = [
  'not',
  'here',
  'there',
  'then',
  'now',
  'also',
  'too',
  'very',
  'just',
  'only',
  'even',
];

/** Contractions of a pronoun, a wh-word, "here" or "there" with be, have, will or would. */
const CONTRACTIONS = [
  "i'm",
  "you're",
  "we're",
  "they're",
  "he's",
  "she's",
  "it's",
  "that's",
  "there's",
  "here's",
  "what's",
  "who's",
  "where's",
  "how's",
  "i've",
  "you've",
  "we've",
  "they've",
  "i'd",
  "you'd",
  "he'd",
  "she'd",
  "we'd",
  "they'd",
  "i'll",
  "you'll",
  "he'll",
  "she'll",
  "it'll",
  "we'll",
  "they'll",
  "that'll",
];

/** Negative contractions of be, have, do and the modal verbs. */
const NEGATIVE_CONTRACTIONS = [
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  "hasn't",
  "haven't",
  "hadn't",
  "don't",
  "doesn't",
  "didn't",
  "can't",
  "couldn't",
  "mightn't",
  "mustn't",
  "shan't",
  "shouldn't",
  "won't",
  "wouldn't",
];

export const STOP_WORDS: ReadonlySet<string> = new Set([
  ...ARTICLES,
  ...PERSONAL_PRONOUNS,
  ...POSSESSIVES,
  ...REFLEXIVE_PRONOUNS,
  ...DEMONSTRATIVES,
  ...WH_WORDS,
  ...AUXILIARIES,
  ...MODALS,
  ...PREPOSITIONS,
  ...CONJUNCTIONS,
  ...DETERMINERS,
  ...ADVERBS,
  ...CONTRACTIONS,
  ...NEGATIVE_CONTRACTIONS,
]);
