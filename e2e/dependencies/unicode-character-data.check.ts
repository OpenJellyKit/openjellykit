// Character names and properties from the Unicode Character Database, with
// answers taken from UnicodeData.txt, Blocks.txt, Scripts.txt and NameAliases.txt.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  versions: ['18.0.0', '18.0.0'],
  rows: [
    ['LATIN CAPITAL LETTER A', 'Lu', 'Uppercase_Letter', 'Latn', 'Basic Latin', '1.1'],
    ['GRINNING FACE', 'So', 'Other_Symbol', 'Zyyy', 'Emoticons', '6.1'],
    ['CJK UNIFIED IDEOGRAPH-4E2D', 'Lo', 'Other_Letter', 'Hani', 'CJK Unified Ideographs', '1.1'],
    ['HANGUL SYLLABLE HAN', 'Lo', 'Other_Letter', 'Hang', 'Hangul Syllables', '2.0'],
    [null, 'Co', 'Private_Use', 'Zzzz', 'Private Use Area', '1.1'],
    [null, 'Cn', 'Unassigned', 'Zzzz', 'Greek and Coptic', null],
  ],
  katakanaMark: {
    generalCategory: 'Lm',
    script: 'Zyyy',
    scriptExtensions: ['Hira', 'Kana'],
    block: 'Katakana',
    age: '1.1',
    eastAsianWidth: 'W',
    verticalOrientation: 'Tr',
  },
  lineFeed: { name: null, aliases: ['LINE FEED', 'NEW LINE', 'END OF LINE', 'LF', 'NL', 'EOL'] },
  byName: ['‍', ' ', '1️⃣'],
};

export default async function check() {
  const names = await import('unicode-character-name');
  const props = await import('unicode-character-properties');
  const rows = [0x41, 0x1f600, 0x4e2d, 0xd55c, 0xe000, 0x378].map((cp) => {
    const category = props.getGeneralCategory(cp);
    return [
      names.getName(cp) ?? null,
      category,
      props.getGeneralCategoryName(category),
      props.getScript(cp),
      props.getBlock(cp)?.name ?? null,
      props.getAge(cp) ?? null,
    ];
  });
  return {
    versions: [names.VERSION, props.VERSION],
    rows,
    katakanaMark: props.getProperties(0x30fc),
    lineFeed: {
      name: names.getName(0x0a) ?? null,
      aliases: names.getAliases(0x0a).map((alias) => alias.alias),
    },
    byName: ['Zero-Width Joiner', 'nbsp', 'keycap digit one'].map((name) => names.fromName(name)),
  };
}
