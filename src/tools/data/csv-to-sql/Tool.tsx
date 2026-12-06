'use client';

import { TextTransformShell } from '@/shells';
import { csvToSql } from './logic';
import { fields } from './options';
import { s } from './strings';

const SAMPLE = `order_id,customer,placed_on,total,paid,note
1001,"Okafor, Avery",2026-03-02,128.40,true,
1002,Mei Tanaka,2026-03-02,59.00,false,"Leave at the ""side"" door"
1003,Lars Berg,2026-03-04,240.15,true,Gift wrap
1004,Zoë Martín,2026-03-05,12.00,true,`;

export default function CsvToSql() {
  return (
    <TextTransformShell
      fields={fields}
      sample={SAMPLE}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: 'insert.sql', mime: 'application/sql' }}
      transform={async (input, options) => {
        const { output, summary } = await csvToSql(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
