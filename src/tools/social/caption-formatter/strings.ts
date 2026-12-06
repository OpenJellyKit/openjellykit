import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('social/caption-formatter', {
  inputLabel: 'Caption',
  inputPlaceholder: 'Paste your caption, with the empty lines where you want them…',
  outputLabel: 'Ready to paste',
  sample:
    'Sunday market haul 🍅🥖\n\nWent early for once and it paid off: first pick of the heirloom tomatoes and the last sourdough loaf.   \n\n\nRecipe for the tomato tart is in my stories.\n\nWhat is your market must-buy?\n\n#farmersmarket #SundayMarket #heirloomtomatoes\n#sourdough #farmersmarket #localfood, #eatseasonal',

  filler: 'Fill empty lines with',
  fillerBraille: 'Braille blank (U+2800)',
  fillerHangul: 'Hangul filler (U+3164)',
  fillerZeroWidth: 'Zero-width space (U+200B)',
  fillerDot: 'A dot',
  fillerHelp: 'The Braille blank looks empty in almost every app and is the safest choice.',
  collapse: 'At most one empty line in a row',
  tidyHashtags: 'Tidy the hashtags at the end',
  tidyHelp: 'Joins the closing hashtags into one line and removes repeats.',
  hashtagGap: 'Empty lines before the hashtags',

  done: (filled: number, tags: number | null, removed: number) => {
    const lines =
      filled > 0
        ? `${pluralize(filled, 'empty line')} filled so they survive pasting.`
        : 'No empty lines to fill.';
    if (tags === null) return lines;
    const repeats = removed > 0 ? `, ${pluralize(removed, 'repeat')} removed` : '';
    return `${lines} ${pluralize(tags, 'hashtag')} at the end${repeats}.`;
  },
  tooManyHashtags: (count: number) =>
    `Instagram allows up to 30 hashtags on a post; this caption has ${count}.`,
  tooLong: (count: string) =>
    `This caption is ${count} characters. Instagram cuts captions off at 2,200.`,
});
