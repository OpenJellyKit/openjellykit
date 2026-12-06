'use client';

import { TextTransformShell } from '@/shells';
import { formatJson } from './logic';
import { s } from './strings';
import { fields } from './options';

const SAMPLE = `{"order":{"id":12345678901234567890,"placed":"2026-03-14T09:26:53Z","items":[{"sku":"KB-104","qty":1,"price":89.50},{"sku":"CBL-USBC","qty":2,"price":12.00}],"shipping":{"method":"standard","address":{"city":"Lisbon","country":"PT"}},"gift":false,"notes":null}}`;

export default function JsonFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={SAMPLE}
      input={{
        label: 'JSON',
        placeholder: s.pasteJsonHereOr,
      }}
      output={{
        label: s.result,
        filename: (options) => (options.indent === 'min' ? 'minified.json' : 'formatted.json'),
        mime: 'application/json',
      }}
      transform={(input, options) => {
        const { output, summary, warnings } = formatJson(input, options);
        return {
          output,
          notice:
            warnings.length > 0
              ? { tone: 'warn', text: [summary, ...warnings].join(' ') }
              : { tone: 'ok', text: summary },
        };
      }}
    />
  );
}
