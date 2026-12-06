# xml-json

XML to a JSON value and a JSON value to XML, under one set of conventions so each direction undoes
the other. Pure and synchronous, no library: XML is checked and parsed by `@/engines/xml-markup`.

| Export                         | Does                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `xmlToJson(xml, options)`      | `{ value, elements, customEntities }`. `value` is `{ [rootName]: content }`.            |
| `jsonToXml(value, options)`    | `{ xml, elements, renamed, replacedCharacters }`.                                       |
| `typedValue(text)`             | A number or boolean for text that is plainly one (`42`, `true`), else the text (`007`). |
| `isXmlName(name)`, `toXmlName` | Checks an element name; repairs any text into one (`first name` → `first_name`).        |
| `GROUP_KEY`                    | `@attributes`: the key that holds attributes in `group` style, read in both directions. |

Conventions:

- An element is a key. Repeated elements become a list; `arrays: 'always'` makes every child a list.
- Attributes are keys with `prefix` (`@id`), grouped under `@attributes`, or dropped.
- Text beside attributes or child elements goes under `textKey` (`#text`). Mixed content keeps its
  text but not its order relative to child elements.
- Only the predefined entities and character references are expanded. Entities from a DOCTYPE are
  kept as written and counted, so entity expansion attacks do nothing.
- In JSON to XML, a list under a key repeats the key; a list inside a list, or at the top, writes
  `itemName` elements. Keys that are not XML names are repaired and counted, characters XML 1.0
  cannot hold become U+FFFD and are counted, and nesting deeper than 1,000 levels throws.
