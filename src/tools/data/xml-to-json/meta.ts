import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'xml-to-json',
  category: 'data',
  title: 'XML to JSON Converter',
  description:
    'Convert XML to JSON with your choice of how attributes, text, repeated elements and value types are written.',
  intro:
    'Turn an XML feed, a SOAP response, a config file or an export into JSON that a script or an API can use. Elements become keys, repeated elements become lists, and attributes become keys with a prefix such as @id, sit under one @attributes key, or are left out.\n\nYou decide whether an element holding only text becomes a plain value or an object, whether every child becomes a list so the shape never changes with the data, and whether numbers and true or false are typed. A document that is not well formed is reported with the line and column of the first problem.',
  keywords: [
    'xml2json',
    'parse xml',
    'xml attributes',
    'soap to json',
    'rss to json',
    'xml feed',
    'convert xml',
    'xml parser',
    'cdata',
    'xml data',
  ],
  related: [
    'data/json-to-xml',
    'data/xml-formatter',
    'data/xml-validator',
    'data/xpath-tester',
    'data/yaml-json-converter',
    'code/json-formatter',
  ],
  howItWorks: [
    'The XML is first checked for well-formedness: matched tags, quoted and unique attributes, legal names and references. The first problem is reported with its line and column.',
    'The five predefined entities and numeric character references are expanded. Entities a DOCTYPE defines are kept as written and pointed out, so no document can expand itself into gigabytes.',
    'CDATA sections become ordinary text, exactly as written. Comments, processing instructions and the XML declaration are left out.',
    'Text that sits beside child elements goes under the text key. Its position among the children is not kept, as JSON objects have no order between keys of different names.',
  ],
  faq: [
    {
      q: 'Why is a single element sometimes a list and sometimes not?',
      a: 'By default only repeated elements become lists, so one <tag> gives a value and two give a list. Set Lists to Always to make every child element a list, which keeps the shape the same whatever the data holds.',
    },
    {
      q: 'Are numbers converted?',
      a: 'Only if you turn on Detect numbers and booleans. Even then, values with leading zeros such as postcodes, and numbers with more than 15 significant digits, stay text so nothing is changed.',
    },
    {
      q: 'What happens to namespaces?',
      a: 'Prefixed names are kept as written, such as soap:Body, and xmlns declarations are kept as attributes, so nothing is lost or guessed.',
    },
    {
      q: 'How large a document can it convert?',
      a: 'Up to 5 MB of XML, nested up to 1,000 levels deep. The conversion runs on your device as you type.',
    },
  ],
  accepts: {
    kinds: ['application/xml'],
    maxFiles: 1,
    action: 'Convert to JSON',
    intent: 'convert',
    relevance: 60,
    text: ['xml'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
