'use client';

import { Table2 } from 'lucide-react';
import { VisualShell } from '@/shells';
import { EmptyState, Notice } from '@/ui';
import {
  buildHtml,
  MAX_COLUMNS,
  MAX_ROWS,
  readTable,
  styleObject,
  tableStyle,
  type TableModel,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

let lastTable: {
  data: string;
  delimiter: Options['delimiter'];
  header: boolean;
  caption: string;
  model: TableModel;
} | null = null;

function tableFor(values: Options): TableModel {
  if (
    lastTable &&
    lastTable.data === values.data &&
    lastTable.delimiter === values.delimiter &&
    lastTable.header === values.header &&
    lastTable.caption === values.caption
  ) {
    return lastTable.model;
  }
  const model = readTable(values);
  lastTable = {
    data: values.data,
    delimiter: values.delimiter,
    header: values.header,
    caption: values.caption,
    model,
  };
  return model;
}

function Preview({ values }: { values: Options }) {
  const model = tableFor(values);
  if (model.columns === 0) {
    return <EmptyState icon={<Table2 aria-hidden="true" />} title={s.empty} />;
  }
  const style = tableStyle(values.styling);
  // Without styling the browser's defaults apply, with a little padding so the cells can be read.
  const plainCell = style ? undefined : 'px-2 py-1 text-left align-top';
  const tableStyleObj = style ? styleObject(style.table) : undefined;
  const captionStyleObj = style ? styleObject(style.caption) : undefined;
  const thStyle = style ? styleObject(style.cell, style.th) : undefined;
  const tdStyle = style ? styleObject(style.cell, style.td) : undefined;
  const tdStripeStyle =
    style && style.stripe.length > 0 ? styleObject(style.cell, style.td, style.stripe) : tdStyle;
  const rows = model.body.length + (model.head ? 1 : 0);
  return (
    // Focusable so a wide table can be scrolled from the keyboard.
    <div
      role="region"
      aria-label={s.previewTitle}
      tabIndex={0}
      className="w-full overflow-x-auto rounded-md border border-line bg-surface p-4"
    >
      {/* The colors, borders and spacing are the tool's output, so they are inline styles. */}
      <table
        aria-label={model.caption ? undefined : s.previewLabel(rows, model.columns)}
        style={tableStyleObj}
      >
        {model.caption ? (
          <caption className={style ? undefined : 'text-left'} style={captionStyleObj}>
            {model.caption}
          </caption>
        ) : null}
        {model.head ? (
          <thead>
            <tr>
              {model.head.map((cell, index) => (
                <th key={index} scope="col" className={plainCell} style={thStyle}>
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {model.body.map((row, rowIndex) => {
            const cellStyle = rowIndex % 2 === 1 ? tdStripeStyle : tdStyle;
            return (
              <tr key={rowIndex}>
                {row.map((cell, index) => (
                  <td key={index} className={plainCell} style={cellStyle}>
                    {cell}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Warnings({ values }: { values: Options }) {
  const model = tableFor(values);
  const notes: string[] = [];
  if (model.totalRows > MAX_ROWS) notes.push(s.truncated(MAX_ROWS, model.totalRows));
  if (model.wide) notes.push(s.tooWide(MAX_COLUMNS));
  else if (model.ragged) notes.push(s.ragged(model.columns));
  return notes.map((text) => (
    <Notice key={text} tone="warn">
      {text}
    </Notice>
  ));
}

export default function HtmlTableGenerator() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      previewTitle={s.previewTitle}
      preview={(values) => <Preview values={values} />}
      code={(values) => [
        { label: s.html, text: buildHtml(tableFor(values), values), filename: 'table.html' },
      ]}
      footer={(values) => <Warnings values={values} />}
    />
  );
}
