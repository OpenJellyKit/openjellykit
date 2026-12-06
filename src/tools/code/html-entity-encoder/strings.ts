import { formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/html-entity-encoder', {
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  mode: 'Escape',
  minimal: 'Markup only',
  named: 'Named',
  numeric: 'All non-ASCII',
  modeHelp:
    'Markup only escapes & < > and quotes. Named and All non-ASCII also make the result pure ASCII.',
  numberBase: 'Numbers',
  decimal: 'Decimal',
  hex: 'Hex',
  quotes: 'Escape quotes',
  quotesHelp: 'Needed when the text goes inside an attribute value.',
  keepMarkup: 'Keep markup escapes',
  keepMarkupHelp: 'Leaves &lt; &gt; &amp; and quote escapes as they are, so markup stays intact.',
  inputLabel: 'Input',
  inputPlaceholder: 'Text or HTML source',
  outputLabel: 'Result',
  sample:
    'Café “Le Cœur” — prices < €12 & “bottomless” coffee\n<a href="/menu?lang=fr&size=large">Menu</a> · 3 × 4 ≠ 11 ✓ 😀\nFrom a feed: Fish &amp; chips &ndash; &pound;9 &#8226; &quot;Caf&eacute;&quot; &#x1F600;',
  noDomParser: 'This browser cannot decode named entities here.',
  noDomParserDetail: 'Numeric entities such as &#233; still work. Try a current browser.',
  encodedCount: (count: number) =>
    plural(count, {
      one: '1 character was encoded.',
      other: `${formatNumber(count, 0)} characters were encoded.`,
    }),
  decodedCount: (count: number) =>
    plural(count, {
      one: '1 entity was decoded.',
      other: `${formatNumber(count, 0)} entities were decoded.`,
    }),
  loneSurrogates: (count: number) =>
    plural(count, {
      one: '1 broken character (a lone surrogate) has no entity and was left as it was.',
      other: `${formatNumber(count, 0)} broken characters (lone surrogates) have no entity and were left as they were.`,
    }),
});
