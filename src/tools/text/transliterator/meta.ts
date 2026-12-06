import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'transliterator',
  category: 'text',
  title: 'Transliterator: Cyrillic and Greek to Latin',
  description:
    'Write Russian, Ukrainian, Bulgarian, Serbian and Greek text in Latin letters using official romanization schemes.',
  intro:
    'Turn “Щукина Юлия” into “Shchukina Iuliia” or “Θεσσαλονίκη” into “Thessaloniki” the way a passport office would. Choose the scheme that fits the language: Russian as in Russian passports (ICAO), the Ukrainian national system of 2010, the Bulgarian system of 2009, the Serbian Latin alphabet, or ISO 9 letter for letter for the other Slavic alphabets, such as Belarusian and Macedonian. Letters of other Cyrillic alphabets, such as Kazakh қ, are left as written and counted in a note. Greek follows ELOT 743, the transcription on Greek passports.\n\nThe rules that depend on position are applied: Ukrainian я at the start of a word is ya and ia elsewhere, Greek αυ is av or af depending on the next sound, and capitals follow the original word.',
  keywords: [
    'romanization',
    'romanize',
    'cyrillic to latin',
    'russian to english letters',
    'greek to latin',
    'translit',
    'passport spelling',
    'iso 9',
    'elot 743',
    'ukrainian',
    'serbian latin',
    'bulgarian',
  ],
  related: [
    'text/remove-diacritics',
    'text/unicode-normalizer',
    'text/slug-generator',
    'text/case-converter',
  ],
  howItWorks: [
    'Each Cyrillic letter is looked up in the table of the scheme you choose. Letters that scheme does not cover, such as ы in Serbian, are written with ISO 9 and counted in the note under the result.',
    'Rules that depend on position are applied: Ukrainian є, ї, й, ю and я at the start of a word, Ukrainian зг as zgh, and Bulgarian -ия at the end of a word as -ia.',
    'Greek is read in pairs where ELOT 743 needs it: αυ, ευ and ηυ, ου, μπ, γγ, γξ and γχ. A diaeresis keeps two vowels apart.',
    'A letter that becomes several Latin letters takes the case of its word: Щ is Shch in “Щукина” and SHCH in “ЩУКИНА”.',
  ],
  faq: [
    {
      q: 'Which Russian scheme is used?',
      a: 'The one in Russian international passports since 2014, which follows ICAO Doc 9303: ж is zh, х is kh, ц is ts, щ is shch, ъ is ie, ю is iu and я is ia. For a reversible, letter-for-letter spelling choose ISO 9.',
    },
    {
      q: 'Can it turn Latin letters back into Cyrillic?',
      a: 'No. It works in one direction only. ISO 9 is the one scheme here that could be reversed, because it uses a different Latin letter for each Cyrillic one.',
    },
    {
      q: 'Why does my name come out differently from my passport?',
      a: 'Passports sometimes keep an older spelling that the holder asked for, and these rules cannot know about it. The result is what the scheme itself produces.',
    },
    {
      q: 'What happens to other scripts and to Latin text?',
      a: 'They are left exactly as they are, so a mixed text keeps its English words, numbers, punctuation and emoji. Up to 5 MB of text is converted in your browser.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown', 'text/csv'],
    maxFiles: 1,
    action: 'Transliterate',
    intent: 'convert',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
