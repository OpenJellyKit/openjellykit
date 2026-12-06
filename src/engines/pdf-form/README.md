# pdf-form

The interactive form (AcroForm) of a PDF: read its fields, fill them in, flatten them. Import it as
`@/engines/pdf-form`. pdf-lib loads lazily inside each call and parses on the calling thread, so
call these from a worker. Used by the Fill PDF Form and PDF Form Fields Inspector tools.

| Export                                   | Does                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `readPdfForm(bytes)`                     | `{ fields, pageCount, xfa, needAppearances, truncated }`. Changes nothing.                           |
| `fillPdfForm(bytes, fills, { flatten })` | Sets each `{ name, value }`, redraws what changed, saves: `{ bytes, readerDrawn }`.                  |
| `flagNames(ff, kind)`                    | The `/Ff` bits a field of that kind sets, by their names in the specification (`readOnly`, `comb`…). |
| `unencodable(font, text)`                | The distinct characters a pdf-lib font cannot encode.                                                |
| `MAX_FIELDS`                             | 5,000: a form with more lists the first ones and sets `truncated`.                                   |

A `FormField` is `{ name, kind, value, defaultValue, options, flags, maxLength, pages, tooltip }`.
`kind` is `text`, `checkbox`, `radio`, `dropdown`, `list`, `button` or `signature`. Values have one
shape per kind, the same in `value`, `defaultValue` and a fill: a string for text (`''` when
empty), `true`/`false` for a checkbox, the chosen option or `null` for a radio group or dropdown,
an array of options for a list box, `null` for buttons and signatures. `pages` are 1-based.

## What filling does

- Each value is checked first, and a `ToolError` names the field: an unknown name, a value of the
  wrong shape, text over `/MaxLen` (counted in UTF-16 units, as readers count), a choice that is
  not offered (an editable dropdown takes any text). A single-line field gets line breaks as
  spaces.
- Checkboxes and radio buttons keep their own on and off pictures; the value picks one. Text,
  dropdowns and lists are redrawn with Helvetica, which covers Western European text only. A value
  with other characters is saved without a drawn appearance, the form is marked
  `NeedAppearances` so readers draw it themselves, and its name is returned in `readerDrawn`.
- `flatten` draws every field into its page and removes the form. Fields that changed, or have no
  picture, or a form marked `NeedAppearances`, are redrawn first; a value Helvetica cannot draw is
  refused, naming the characters. A signature or button with no picture, or a checkbox or radio
  button with no picture for its state, shows nothing in a reader and is left out.
- XFA is removed from a form that is filled: pdf-lib cannot keep it in step, and readers that
  prefer XFA would otherwise show the old values. A form that is XFA only has no fields here.
- Encrypted files are refused. Signatures are listed, never signed or cleared.
