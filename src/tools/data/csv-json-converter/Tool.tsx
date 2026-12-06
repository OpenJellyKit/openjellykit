'use client';

import { TextTransformShell } from '@/shells';
import { convertCsvJson } from './logic';
import { fields } from './options';
import { s } from './strings';

const SAMPLE = `order_id,customer,city,total,paid
1001,"Okafor, Avery",Lisbon,128.40,true
1002,Mei Tanaka,Osaka,59.00,false
1003,"Lars ""Lasse"" Berg",Oslo,240.15,true`;

export default function CsvJsonConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={SAMPLE}
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
      }}
      output={{
        label: s.resultLabel,
        filename: (options) => (options.direction === 'csv-to-json' ? 'data.json' : 'data.csv'),
        mime: 'text/plain',
      }}
      swap={(options) => ({
        direction: options.direction === 'csv-to-json' ? 'json-to-csv' : 'csv-to-json',
      })}
      transform={async (input, options) => {
        const { output, summary } = await convertCsvJson(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
