import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/hashtag-suggester', {
  inputLabel: 'Post draft',
  inputPlaceholder: 'Paste the text of your post, caption or article',
  outputLabel: 'Suggested hashtags',
  maxCount: 'How many',
  letterCase: 'Letter case',
  camelCase: 'CamelCase',
  lowercase: 'lowercase',
  phrases: 'Two-word tags',
  phrasesHelp: 'Also suggest pairs of words that appear together more than once.',
  separator: 'Separate with',
  spaces: 'Spaces',
  newLines: 'New lines',
  sample:
    'Planted the winter garlic at the allotment this morning. Garlic needs a cold spell to form proper bulbs, so late autumn is the right time. I split three heads into cloves and planted them 15 cm apart in raised beds.\n\nNext week: mulching the raised beds with leaf mould, and checking the broad beans. #allotment',
  noKeywords:
    'No keywords found. Write a few sentences about the post; words of three letters or more that are not everyday words like “the” or “because” are used.',
  made: (count: number) => `${pluralize(count, 'hashtag')} suggested, most frequent first.`,
  madeWithExisting: (count: number, existing: number) =>
    `${pluralize(count, 'hashtag')} suggested, most frequent first. ${pluralize(existing, 'tag')} already in the draft left out.`,
  // Everyday English words that never make a useful tag, separated by |. Written for this tool.
  stopwords:
    'a|about|above|across|after|again|against|all|almost|along|already|also|although|always|am|among|an|and|another|any|anyone|anything|are|around|as|at|away|back|be|because|been|before|being|below|best|better|between|both|but|by|came|can|cannot|could|did|do|does|doing|done|down|during|each|either|else|enough|even|ever|every|everyone|everything|few|first|for|from|further|get|gets|getting|give|go|goes|going|gone|good|got|great|had|has|have|having|he|her|here|hers|herself|him|himself|his|how|however|i|if|in|into|is|it|its|itself|just|keep|know|last|later|least|less|let|like|little|lot|lots|made|make|makes|many|may|me|might|more|most|much|must|my|myself|need|needs|never|new|next|no|nor|not|nothing|now|of|off|often|old|on|once|one|only|or|other|others|our|ours|ourselves|out|over|own|per|put|quite|rather|really|right|said|same|say|says|see|seen|she|should|since|so|some|someone|something|soon|still|such|take|than|that|the|their|theirs|them|themselves|then|there|these|they|thing|things|think|this|those|though|three|through|time|to|today|together|too|two|under|until|up|upon|us|use|used|using|very|via|want|was|way|we|week|well|went|were|what|whatever|when|where|whether|which|while|who|whom|whose|why|will|with|within|without|would|yes|yet|you|your|yours|yourself|yourselves|i’m|i’ve|i’ll|i’d|it’s|that’s|there’s|don’t|doesn’t|didn’t|can’t|won’t|isn’t|aren’t|wasn’t|weren’t|let’s|you’re|we’re|they’re|we’ve|you’ve',
});
