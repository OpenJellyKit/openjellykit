import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hashtag-suggester',
  category: 'social',
  title: 'Hashtag Suggester',
  description:
    'Paste a post draft and get hashtag ideas drawn from its own keywords and repeated phrases, ranked by how often they appear.',
  intro:
    'Stuck for tags under a caption or blog post? Paste the draft and this tool picks out the words it keeps coming back to, plus any two-word phrase used more than once, and turns them into hashtags, most frequent first. Everyday words such as “the”, “because” and “really” are skipped, as are links, e-mail addresses, @mentions and tags you have already written.\n\nThe ideas come only from your text, so they describe your post rather than chase what is trending; there is no list of popular tags behind it and nothing is looked up online. Check each one before you post, and drop any that are too broad to be found or too odd to be searched.',
  keywords: [
    'hashtag generator',
    'hashtag ideas',
    'keyword extractor',
    'instagram tags',
    'caption hashtags',
    'tags from text',
    'post keywords',
    'find hashtags',
    'tiktok hashtags',
  ],
  related: [
    'social/hashtag-formatter',
    'social/caption-formatter',
    'social/social-character-counter',
    'data/frequency-counter',
  ],
  howItWorks: [
    'Links, e-mail addresses, @mentions and existing hashtags are taken out first. The rest is split into phrases at punctuation and into words at spaces and hyphens.',
    'Words with fewer than three letters, words made of digits and a list of about 250 everyday English words are skipped. A possessive “’s” is dropped, so “Sam’s” and “Sam” count together.',
    'Each remaining word scores one point per use, with a little extra for a capitalised word in mid-sentence (often a name) and for a long word. A two-word phrase with no punctuation between the words is suggested once it appears twice, at one and a half points per use.',
    'Tags are written in CamelCase (#LeafMould) or lowercase with accents kept, and the list stops at the number you choose, up to 30.',
  ],
  faq: [
    {
      q: 'Does it know which hashtags are popular?',
      a: 'No. It works only from your text, in your browser, with no connection to any social network. Popular tags change daily; look one up on the platform before relying on it.',
    },
    {
      q: 'Does it work in other languages?',
      a: 'Words in any script that separates words with spaces are found, accents included. The list of everyday words to skip is English only, so in other languages common words may appear and need removing by hand. Languages written without spaces, such as Chinese or Japanese, are not split into words.',
    },
    {
      q: 'How many hashtags should I use?',
      a: 'It depends on the platform and changes over time. A handful of specific tags usually does more than thirty broad ones; set the count to what your platform allows and you think is useful.',
    },
    {
      q: 'Is my draft stored or sent anywhere?',
      a: 'No. The text is analysed in this browser tab and is gone when you close it.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Suggest hashtags',
    intent: 'extract',
    relevance: 20,
    text: ['prose'],
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
