import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from './growth';
import { synonymGroups } from '@/content/synonyms';
import {
  createKindLookup,
  createSearcher,
  editDistance,
  isAdjacentSwap,
  normalise,
  parseQuery,
  singular,
  tokenize,
  type KindWords,
  type SearchDoc,
} from './search';

const docs: SearchDoc[] = [
  {
    id: 'pdf/merge-pdf',
    title: 'Merge PDF',
    description: 'Combine several PDF files into one document.',
    keywords: ['combine pdf', 'join pdf'],
  },
  {
    id: 'pdf/split-pdf',
    title: 'Split PDF',
    description: 'Split a PDF into separate files by page range.',
    keywords: ['extract pages', 'separate pdf'],
  },
  {
    id: 'code/json-formatter',
    title: 'JSON Formatter & Validator',
    description: 'Format, minify and validate JSON.',
    keywords: ['beautify', 'pretty print', 'lint'],
  },
  {
    id: 'image/image-compressor',
    title: 'Image Compressor & Converter',
    description: 'Shrink image file sizes and convert formats.',
    keywords: ['reduce image size', 'png to jpg'],
  },
  {
    id: 'image/image-resizer',
    title: 'Image Resizer',
    description: 'Resize images to exact pixels.',
    keywords: ['scale image', 'dimensions'],
  },
  {
    id: 'code/base64',
    title: 'Base64 Encoder & Decoder',
    description: 'Encode text to Base64 or decode it back.',
    keywords: ['b64', 'atob'],
  },
  {
    id: 'social/qr-code-generator',
    title: 'QR Code Generator',
    description: 'Make a QR code for a link.',
    keywords: ['qr generator', 'barcode'],
  },
  {
    id: 'text/word-counter',
    title: 'Word & Character Counter',
    description: 'Count words and characters.',
    keywords: ['word count', 'reading time'],
  },
];

const search = createSearcher(docs, synonymGroups);
const ids = (query: string) => search(query).map((hit) => hit.doc.id);
const top = (query: string) => ids(query)[0];

describe('text helpers', () => {
  it('normalises case, accents and punctuation', () => {
    expect(normalise('  JSON Formatter & Validator ')).toBe('json formatter validator');
    expect(normalise('Café—Crème')).toBe('cafe creme');
    expect(tokenize('png-to-jpg!')).toEqual(['png', 'to', 'jpg']);
    expect(tokenize('   ')).toEqual([]);
  });

  it('measures edit distance with an early exit', () => {
    expect(editDistance('kitten', 'kitten', 2)).toBe(0);
    expect(editDistance('formater', 'formatter', 2)).toBe(1);
    expect(editDistance('fromatter', 'formatter', 2)).toBe(1);
    expect(editDistance('kitten', 'sitting', 2)).toBe(3);
    expect(editDistance('a', 'abcdef', 2)).toBe(3);
  });

  it('measures edit distance the same with its rows reused between calls', () => {
    // A long pair first, so the shorter ones below run in rows with old values left in them.
    expect(editDistance('abcdefghijklmnopqrstuvwxyz', 'abcdefghijklmnopqrstuvwxzy', 2)).toBe(1);
    expect(editDistance('ca', 'ac', 2)).toBe(1);
    expect(editDistance('compres', 'compress', 1)).toBe(1);
    expect(editDistance('abc', 'xyz', 2)).toBe(3);
    expect(editDistance('', 'ab', 2)).toBe(2);
  });
});

describe('singular', () => {
  it('strips common plural endings', () => {
    expect(singular('documents')).toBe('document');
    expect(singular('boxes')).toBe('box');
    expect(singular('copies')).toBe('copy');
    expect(singular('batches')).toBe('batch');
    expect(singular('pdfs')).toBe('pdf');
  });

  it('leaves words that only look plural', () => {
    expect(singular('css')).toBe('css');
    expect(singular('status')).toBe('status');
    expect(singular('analysis')).toBe('analysis');
    expect(singular('gas')).toBe('gas');
    expect(singular('json')).toBe('json');
  });
});

describe('matching', () => {
  it('finds a tool by its exact title, whatever the case', () => {
    expect(top('merge pdf')).toBe('pdf/merge-pdf');
    expect(top('MERGE PDF')).toBe('pdf/merge-pdf');
  });

  it('matches while the word is still being typed', () => {
    expect(top('mer')).toBe('pdf/merge-pdf');
    expect(top('json fo')).toBe('code/json-formatter');
    expect(ids('qr')).toContain('social/qr-code-generator');
  });

  it('matches keywords the title does not contain', () => {
    expect(top('beautify')).toBe('code/json-formatter');
    expect(top('combine pdf')).toBe('pdf/merge-pdf');
    expect(top('reading time')).toBe('text/word-counter');
  });

  it('tolerates typos', () => {
    expect(top('jsn formater')).toBe('code/json-formatter');
    expect(top('mereg pdf')).toBe('pdf/merge-pdf');
    expect(top('reziser')).toBe('image/image-resizer');
  });

  it('understands synonyms from the site-wide list', () => {
    expect(top('join documents')).toBe('pdf/merge-pdf');
    expect(ids('picture')).toEqual(
      expect.arrayContaining(['image/image-compressor', 'image/image-resizer']),
    );
    expect(top('compress photo')).toBe('image/image-compressor');
  });

  it('treats singular and plural alike', () => {
    expect(top('merge pdfs')).toBe('pdf/merge-pdf');
    expect(top('resize images')).toBe('image/image-resizer');
    expect(top('qr codes')).toBe('social/qr-code-generator');
    expect(top('count word')).toBe('text/word-counter');
  });

  it('matches a title typed without spaces', () => {
    expect(top('jsonformatter')).toBe('code/json-formatter');
    expect(top('base 64')).toBe('code/base64');
  });

  it('ignores filler words', () => {
    expect(top('how to merge a pdf for free online')).toBe('pdf/merge-pdf');
    expect(top('merge a pdf for free online')).toBe('pdf/merge-pdf');
    expect(top('the json formatter tool')).toBe('code/json-formatter');
    expect(top('i want to merge pdfs please')).toBe('pdf/merge-pdf');
    expect(top('can i get a qr code')).toBe('social/qr-code-generator');
  });

  it('forgives one swapped pair in a three-letter word', () => {
    expect(isAdjacentSwap('pfd', 'pdf')).toBe(true);
    expect(isAdjacentSwap('dpf', 'pdf')).toBe(true);
    expect(isAdjacentSwap('pdf', 'pdf')).toBe(false);
    expect(isAdjacentSwap('fdp', 'pdf')).toBe(false);
    expect(isAdjacentSwap('pd', 'pdf')).toBe(false);
    expect(top('pfd merge')).toBe('pdf/merge-pdf');
    expect(top('merge dpf')).toBe('pdf/merge-pdf');
  });

  it('reads "how many" as counting', () => {
    expect(top('how many words')).toBe('text/word-counter');
    // Only a hint: "how many" never rules a tool out.
    expect(top('how many pdfs can i merge')).toBe('pdf/merge-pdf');
  });

  it('requires every meaningful word to match something', () => {
    expect(ids('merge spreadsheet')).toEqual([]);
    expect(ids('zzzz')).toEqual([]);
  });

  it('returns nothing for an empty query', () => {
    expect(search('')).toEqual([]);
    expect(search('   ')).toEqual([]);
    expect(search('!!!')).toEqual([]);
  });
});

describe('ranking', () => {
  it('puts a title match above a description match', () => {
    const results = ids('split');
    expect(results[0]).toBe('pdf/split-pdf');
  });

  it('prefers the tool whose title starts with the query', () => {
    expect(ids('image')[0]).toMatch(/^image\//);
    expect(ids('pdf').slice(0, 2).sort()).toEqual(['pdf/merge-pdf', 'pdf/split-pdf']);
  });

  it('honours the limit and orders by score', () => {
    const hits = search('pdf', 1);
    expect(hits).toHaveLength(1);
    const all = search('image');
    for (let index = 1; index < all.length; index += 1) {
      expect(all[index - 1]!.score).toBeGreaterThanOrEqual(all[index]!.score);
    }
  });

  it(
    'searches a registry-sized index in time that grows with its size',
    () => {
      const many = (count: number): SearchDoc[] =>
        Array.from({ length: count }, (_, index) => ({
          id: `code/tool-${index}`,
          title: `Tool ${index} ${['Formatter', 'Converter', 'Generator', 'Viewer'][index % 4]}`,
          description: 'A description with a handful of ordinary words in it for matching.',
          keywords: ['alpha', 'beta', `key${index}`],
        }));
      const big = createSearcher([...many(700), ...docs], synonymGroups);
      expect(big('merge pdf')[0]?.doc.id).toBe('pdf/merge-pdf');
      // Each keystroke searches every tool, so the time must grow in step with their number.
      const growth = measureGrowth(
        (count) => createSearcher([...many(count), ...docs], synonymGroups),
        (search) => {
          for (const query of ['json', 'merge pdf', 'formater', 'tool 4', 'convert picture']) {
            search(query);
          }
        },
        { start: 50, max: 1_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'answers a long pasted text, not every word of which matches, in time that grows with its length',
    () => {
      const many: SearchDoc[] = Array.from({ length: 700 }, (_, index) => ({
        id: `code/tool-${index}`,
        title: `Tool ${index} ${['Formatter', 'Converter', 'Generator', 'Viewer'][index % 4]}`,
        description: 'A description with a handful of ordinary words in it for matching.',
        keywords: ['alpha', 'beta', `key${index}`],
      }));
      const big = createSearcher([...many, ...docs], synonymGroups);
      const pasted = (count: number) =>
        Array.from({ length: count }, (_, index) => `w${index}`).join(' ');
      const result = big.answer(`merge pdf ${pasted(300)}`);
      expect(result).toMatchObject({ exact: false, hits: [] });
      expect(big.answer('merge pdf qqqq').hits[0]?.doc.id).toBe('pdf/merge-pdf');
      // Each word pasted in may be dropped in turn, so the time must grow in step with their number.
      const growth = measureGrowth(
        (count) => `merge pdf ${pasted(count)}`,
        (query) => big.answer(query),
        { start: 10, max: 400 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

const kinds: KindWords[] = [
  { id: 'application/pdf', family: 'pdf', extensions: ['pdf'] },
  { id: 'image/jpeg', family: 'image', extensions: ['jpg', 'jpeg'] },
  { id: 'image/png', family: 'image', extensions: ['png'] },
  { id: 'image/heic', family: 'image', extensions: ['heic', 'heif'] },
  { id: 'audio/mpeg', family: 'audio', extensions: ['mp3'] },
  { id: 'audio/wav', family: 'audio', extensions: ['wav'] },
  { id: 'video/mp4', family: 'video', extensions: ['mp4'] },
  { id: 'application/vnd.word', family: 'document', extensions: ['docx', 'doc'] },
];

const fileDocs: SearchDoc[] = [
  {
    id: 'image/image-converter',
    title: 'Image Converter',
    description: 'Convert images between formats.',
    keywords: ['change format', 'jpg', 'png'],
    accepts: ['image/jpeg', 'image/png', 'image/heic'],
    produces: ['image/jpeg', 'image/png'],
    converts: true,
  },
  {
    id: 'image/png-to-jpg',
    title: 'PNG to JPG Converter',
    description: 'Turn PNG images into JPG.',
    keywords: [],
    accepts: ['image/png'],
    produces: ['image/jpeg'],
    converts: true,
    host: 'image/image-converter',
  },
  {
    id: 'image/jpg-to-png',
    title: 'JPG to PNG Converter',
    description: 'Turn JPG images into PNG.',
    keywords: [],
    accepts: ['image/jpeg'],
    produces: ['image/png'],
    converts: true,
    host: 'image/image-converter',
  },
  {
    id: 'image/sepia',
    title: 'Sepia Filter',
    description: 'Give a photo an old look.',
    keywords: [],
    accepts: ['image/jpeg', 'image/png'],
    produces: ['image/jpeg', 'image/png'],
  },
  {
    id: 'media/extract-audio-from-video',
    title: 'Extract Audio From Video',
    description: 'Save the sound of a video as a WAV file.',
    keywords: [],
    accepts: ['video/mp4'],
    produces: ['audio/wav'],
    converts: true,
  },
  {
    id: 'pdf/zz-pdf-inspector',
    title: 'PDF Inspector',
    description: 'Look inside a document.',
    keywords: [],
    accepts: ['application/pdf'],
  },
  {
    id: 'pdf/aa-pdf-viewer',
    title: 'PDF Viewer',
    description: 'Look at a document.',
    keywords: [],
    accepts: ['application/pdf'],
  },
];

describe('conversions', () => {
  const lookup = createKindLookup(kinds);
  const files = createSearcher(fileDocs, synonymGroups, { kinds });
  const fileIds = (query: string) => files(query).map((hit) => hit.doc.id);

  it('looks words up by extension, family and everyday name', () => {
    expect([...(lookup('jpeg') ?? [])]).toEqual(['image/jpeg']);
    expect([...(lookup('mp4s') ?? [])]).toEqual(['video/mp4']);
    expect(lookup('photo')).toEqual(new Set(['image/jpeg', 'image/png', 'image/heic']));
    expect(lookup('word')).toEqual(new Set(['application/vnd.word']));
    expect(lookup('banana')).toBeUndefined();
  });

  it('reads "to", "2" and "into" between two kinds', () => {
    for (const query of ['png to jpg', 'png 2 jpg', 'PNG into JPG', 'png2jpg', 'from png to jpg']) {
      expect(parseQuery(query, lookup).conversion, query).toEqual({ from: 'png', to: 'jpg' });
    }
    expect(parseQuery('png jpg', lookup).conversion).toBeNull();
    expect(parseQuery('cm to inches', lookup).conversion).toBeNull();
    expect(parseQuery('base 2', lookup).conversion).toBeNull();
    expect(parseQuery('base 2', lookup).words.map((word) => word.word)).toEqual(['base', '2']);
  });

  it('puts tools that take X and make Y first', () => {
    expect(fileIds('heic to jpg')[0]).toBe('image/image-converter');
    expect(fileIds('heic into jpg')[0]).toBe('image/image-converter');
    expect(fileIds('convert heic to jpg')[0]).toBe('image/image-converter');
  });

  it('lets the preset that names both ends lead', () => {
    expect(fileIds('png to jpg')[0]).toBe('image/png-to-jpg');
    expect(fileIds('jpg 2 png')[0]).toBe('image/jpg-to-png');
  });

  it('finds a tool that makes the right family when none makes the exact kind', () => {
    expect(fileIds('mp4 to mp3')).toEqual(['media/extract-audio-from-video']);
  });

  it('gives no conversion credit to a tool whose job is not converting', () => {
    expect(fileIds('png to jpg')).not.toContain('image/sepia');
  });

  it('needs both ends to be kinds', () => {
    expect(fileIds('banana to jpg')).toEqual([]);
  });
});

describe('presets and popularity', () => {
  it('keeps a preset below its host when the query does not name both ends', () => {
    const files = createSearcher(fileDocs, synonymGroups, { kinds });
    const found = files('jpg converter').map((hit) => hit.doc.id);
    expect(found[0]).toBe('image/image-converter');
    expect(found).toEqual(expect.arrayContaining(['image/png-to-jpg', 'image/jpg-to-png']));
  });

  it('breaks ties by use, and only ties', () => {
    const plain = createSearcher(fileDocs, synonymGroups, { kinds });
    const ranked = createSearcher(fileDocs, synonymGroups, {
      kinds,
      popularity: ['pdf/zz-pdf-inspector', 'image/image-converter'],
    });
    expect(plain('pdf').map((hit) => hit.doc.id)).toEqual([
      'pdf/zz-pdf-inspector',
      'pdf/aa-pdf-viewer',
    ]);
    // Equal titles in length fall back to the alphabet without a rank...
    expect(createSearcher(fileDocs.slice(5).reverse(), synonymGroups)('pdf')[0]?.doc.id).toBe(
      'pdf/zz-pdf-inspector',
    );
    expect(ranked('pdf')[0]?.doc.id).toBe('pdf/zz-pdf-inspector');
    // ...and a popular tool never jumps a better text match.
    expect(ranked('pdf viewer')[0]?.doc.id).toBe('pdf/aa-pdf-viewer');
  });
});

describe('remembered word scores', () => {
  it('answers the same after other queries as a searcher that has served none', () => {
    const queries = [
      'p',
      'pd',
      'pdf',
      'pdf t',
      'pdf to jpg',
      'png to jpg',
      'compress',
      'compress image',
      'merge spreadsheet pdf',
      'jsno formater',
      'shrink',
      'reduce image size',
    ];
    const used = createSearcher(fileDocs, synonymGroups, { kinds });
    // Twice over, so the second pass reads every word back from what the first remembered.
    for (const round of [1, 2]) {
      for (const query of queries) {
        const fresh = createSearcher(fileDocs, synonymGroups, { kinds });
        expect(used.answer(query), `${query} (round ${round})`).toEqual(fresh.answer(query));
      }
    }
  });

  it('answers a query of more than a few words, which it does not remember, the same', () => {
    const long = 'please merge these two pdf files into one document for me online';
    expect(search.answer(long)).toEqual(createSearcher(docs, synonymGroups).answer(long));
  });
});

describe('answers that are never empty', () => {
  it('falls back to the closest matches with one word dropped', () => {
    const result = search.answer('merge spreadsheet pdf');
    expect(result.exact).toBe(false);
    expect(result.hits[0]?.doc.id).toBe('pdf/merge-pdf');
    expect(search('merge spreadsheet pdf')).toEqual([]);
  });

  it('reports an exact answer when every word matched', () => {
    const result = search.answer('merge pdf');
    expect(result.exact).toBe(true);
    expect(result.words).toEqual(['merge', 'pdf']);
  });

  it('has nothing closer to offer for one unknown word', () => {
    expect(search.answer('zzzz')).toMatchObject({ hits: [], exact: true });
  });

  it('copes with hostile input', () => {
    expect(Array.isArray(search.answer('to to to 2 2 into').hits)).toBe(true);
    expect(search.answer('2'.repeat(500)).hits).toEqual([]);
    expect(search.answer(`${'a '.repeat(2000)}merge pdf`).hits[0]?.doc.id).toBe('pdf/merge-pdf');
    expect(search.answer('\u0000‮<script>').hits).toEqual([]);
  });

  it('prefers a focused exact keyword phrase over a partial prefix of a long composite title', () => {
    const pair = createSearcher(
      [
        {
          id: 'pdf/merge-pdf',
          title: 'Merge PDF',
          description: 'Combine several PDF files into one document.',
          keywords: ['merge pdf', 'combine pdf', 'combine documents', 'document'],
        },
        {
          id: 'pdf/combine-pdf-and-images',
          title: 'Combine PDF and Images into One PDF',
          description: 'Combine PDF files and images into one unified PDF document.',
          keywords: ['combine pdf and images', 'mix pdf and images'],
        },
      ],
      synonymGroups,
    );
    expect(pair('combine documents')[0]?.doc.id).toBe('pdf/merge-pdf');
    expect(pair('combine document')[0]?.doc.id).toBe('pdf/merge-pdf');
    expect(pair('combine pdf')[0]?.doc.id).toBe('pdf/merge-pdf');
    expect(pair('combine pdf and images')[0]?.doc.id).toBe('pdf/combine-pdf-and-images');
  });
});
