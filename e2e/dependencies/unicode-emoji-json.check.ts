// Emoji names, groups and versions from Unicode's emoji data.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  grinning: {
    name: 'grinning face',
    slug: 'grinning_face',
    group: 'Smileys & Emotion',
    emoji_version: '1.0',
    unicode_version: '1.0',
    skin_tone_support: false,
  },
  waveTones: true,
  many: true,
  ordered: '😀',
};

export default async function check() {
  const { default: byEmoji } = await import('unicode-emoji-json/data-by-emoji.json');
  const { default: ordered } = await import('unicode-emoji-json/data-ordered-emoji.json');
  return {
    grinning: byEmoji['😀'],
    waveTones: byEmoji['👋']?.skin_tone_support === true,
    many: Object.keys(byEmoji).length > 1800,
    ordered: ordered[0],
  };
}
