import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'uuid-generator',
  category: 'code',
  title: 'UUID Generator',
  description:
    'Generate random (v4) or time-ordered (v7) UUIDs from the browser’s cryptographic random source, one at a time or up to 500 at once.',
  intro:
    'Create universally unique identifiers for database keys, request ids, file names and test fixtures. Choose version 4 for purely random ids, or version 7 when you want ids that sort by creation time and index well in databases.\n\nEvery id is built from the browser’s cryptographic random source, and you can generate up to 500 in one go.',
  keywords: [
    'uuid',
    'guid',
    'unique id',
    'identifier',
    'uuid v4',
    'uuid v7',
    'random id',
    'bulk uuid',
  ],
  related: [
    'security/password-generator',
    'security/hash-generator',
    'calc/timestamp-converter',
    'code/json-formatter',
  ],
  howItWorks: [
    'A version 4 UUID is 122 random bits plus six fixed bits that mark the version and variant.',
    'A version 7 UUID starts with the current time in milliseconds. A 12-bit counter follows, so that ids made within the same millisecond on this page still sort in the order they were created, and then 62 random bits.',
    'Randomness comes from crypto.getRandomValues, the same source browsers use for encryption keys.',
  ],
  faq: [
    {
      q: 'Can two generated UUIDs ever collide?',
      a: 'In theory yes, in practice no. You would need to generate about a billion version 4 UUIDs every second for decades before a single collision became likely.',
    },
    {
      q: 'Should I pick v4 or v7?',
      a: 'Use v7 for database primary keys, because time-ordered ids keep indexes compact and inserts fast. Use v4 when an id must not reveal when it was created.',
    },
    {
      q: 'Is a GUID the same thing?',
      a: 'Yes. GUID is the name Microsoft uses for the same 128-bit identifier. Turn on uppercase and braces if a Windows tool expects that style.',
    },
  ],
});
