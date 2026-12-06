import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/xml-markup', {
  empty: 'There is no XML here yet.',
  noRoot: 'The document has no root element.',
  multipleRoots: (name: string) =>
    `A second top-level element <${name}> was found. An XML document has exactly one root element.`,
  textOutsideRoot:
    'Text was found outside the root element. Only comments and processing instructions may sit there.',
  unclosedTag: (name: string, line: number) =>
    `The element <${name}> opened on line ${line} is never closed.`,
  unfinishedTag: (name: string) => `The tag <${name}> is not finished: its closing > is missing.`,
  mismatchedTag: (found: string, expected: string, line: number) =>
    `Found </${found}> where </${expected}> was expected (it was opened on line ${line}).`,
  unexpectedEndTag: (name: string) => `Found </${name}> but no element is open to close.`,
  badEndTag: (name: string) =>
    `The closing tag </${name}> has something other than > after its name.`,
  badName: 'A tag or processing instruction has a missing or invalid name.',
  strayLessThan: 'A < sign is not followed by a tag name. Write &lt; for a literal <.',
  badMarkup: 'Unknown markup after <!. Expected a comment, a CDATA section or a DOCTYPE.',
  missingSpace: 'Attributes must be separated from the tag name and from each other by a space.',
  badAttribute: 'An attribute has an invalid name.',
  attributeWithoutValue: (name: string) =>
    `The attribute ${name} has no value. In XML every attribute needs ="value".`,
  unquotedAttribute: (name: string) => `The value of the attribute ${name} must be in quotes.`,
  duplicateAttribute: (name: string) => `The attribute ${name} appears twice on the same element.`,
  ltInAttribute: (name: string) =>
    `The value of the attribute ${name} contains <, which must be written &lt;.`,
  badEntity: 'An & is not part of an entity reference. Write &amp; for a literal &.',
  undefinedEntity: (name: string) =>
    `The entity &${name}; is not defined. XML predefines only &amp; &lt; &gt; &quot; and &apos;.`,
  badCharRef: 'A character reference points to a character that XML does not allow.',
  illegalChar: (codePoint: string) => `The character ${codePoint} is not allowed in XML.`,
  unclosedComment: 'A comment is opened with <!-- but never closed with -->.',
  doubleHyphen: 'A comment contains -- or ends with -, which XML does not allow.',
  unclosedCdata: 'A CDATA section is opened but never closed with ]]>.',
  cdataOutsideRoot: 'A CDATA section was found outside the root element.',
  cdataEndInText: 'The sequence ]]> appears in text. Write ]]&gt; instead.',
  unclosedPi: 'A processing instruction is opened with <? but never closed with ?>.',
  misplacedDeclaration:
    'The XML declaration <?xml …?> may only appear at the very start of the document.',
  badDeclaration: 'The XML declaration must start with a version, such as <?xml version="1.0"?>.',
  unclosedDoctype: 'The DOCTYPE declaration is never closed.',
  misplacedDoctype: 'A DOCTYPE may appear only once, before the root element.',
  tooDeep: (limit: number) => `Elements are nested more than ${limit} levels deep.`,
  position: (line: number, column: number) => `Line ${line}, column ${column}`,
});
