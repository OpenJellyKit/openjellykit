import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/xml-formatter', {
  mode: 'Layout',
  pretty: 'Pretty print',
  minify: 'Minify',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tab: 'Tab',
  keepComments: 'Keep comments',
  inputLabel: 'XML',
  inputPlaceholder: 'Paste XML here, or drop an .xml file',
  outputLabel: 'Result',
  formatted: (elements: number, depth: number) =>
    `${pluralize(elements, 'element')} laid out, nested ${pluralize(depth, 'level')} deep.`,
  minified: (before: number, after: number) =>
    `Minified from ${pluralize(before, 'character')} to ${pluralize(after, 'character')}.`,
  sample: `<?xml version="1.0" encoding="UTF-8"?>
<catalog><!-- Spring reading list --><book id="bk101" lang="en"><title>Field Notes on Rivers</title><author>Imani Okoro</author><price currency="EUR">18.50</price><tags><tag>nature</tag><tag>essays</tag></tags></book><book id="bk102" lang="fr"><title>La Ville en Hiver</title><author>Élodie Marchand</author><price currency="EUR">22.00</price><summary>A city <em>after</em> the first snow.</summary></book></catalog>`,
});
