import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-to-xml',
  category: 'data',
  title: 'JSON to XML Converter',
  description:
    'Convert JSON to well-formed XML, with a root element of your choice and prefixed keys written as attributes.',
  intro:
    'Turn a JSON object into XML for a system that only speaks XML: a legacy API, a SOAP service, an import format or a config file. Each key becomes an element, a list repeats its key once per item, and keys that start with a prefix such as @ become attributes, so {"@id": 7} gives id="7".\n\nThe result is always well formed. Special characters are escaped, keys that are not valid element names are repaired and pointed out, and characters XML cannot hold are replaced and counted rather than written into a broken file. It reads the conventions the XML to JSON converter writes, so the two undo each other.',
  keywords: [
    'json2xml',
    'json to xml online',
    'xml attributes',
    'xml root element',
    'convert json',
    'soap xml',
    'xml export',
    'xml serializer',
    'json api to xml',
    'escape xml',
  ],
  related: [
    'data/xml-to-json',
    'data/xml-formatter',
    'data/xml-validator',
    'code/json-formatter',
    'data/yaml-json-converter',
  ],
  howItWorks: [
    'The JSON is parsed strictly. A syntax error is reported with its line and column instead of a half-written document.',
    'With Use the only key as the root on, an object with a single key that holds an object or a value uses that key as the root element. Anything else is wrapped in the root element you name.',
    'A list under a key writes the key once per item. A list inside a list, or at the top, writes one list item element per value. Null and empty strings become empty elements.',
    'Text is escaped for &, < and >, and attribute values also for quotes, tabs and line breaks, so every value reads back as the same text.',
  ],
  faq: [
    {
      q: 'How do I make an attribute?',
      a: 'Start the key with the attribute prefix, @ by default: {"book": {"@id": "7", "title": "Dune"}} gives <book id="7"><title>Dune</title></book>. Keys grouped under an @attributes object work too. A key named #text becomes the element’s own text.',
    },
    {
      q: 'What happens to keys with spaces or that start with a digit?',
      a: 'XML element names cannot contain spaces or start with a digit, so first name becomes first_name and 1st becomes _1st. The result notes how many keys were changed.',
    },
    {
      q: 'Are numbers kept exactly?',
      a: 'Numbers are written as they parse in JavaScript. A whole number longer than about 15 digits cannot be held exactly, and the tool warns when it meets one; put such numbers in quotes to keep every digit.',
    },
    {
      q: 'How large a file can it convert?',
      a: 'Up to 5 MB of JSON, nested up to 1,000 levels deep. The conversion runs on your device as you type.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Convert to XML',
    intent: 'convert',
    relevance: 25,
    text: ['json'],
  },
  produces: { kinds: ['application/xml'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
