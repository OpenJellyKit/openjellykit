'use client';

import { Table2 } from 'lucide-react';
import { VisualShell } from '@/shells';
import { EmptyState, Notice } from '@/ui';
import { buildHtml, MAX_COLUMNS, MAX_ROWS, readTable, styleObject, tableStyle } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function Preview({ values }: { values: Options }) {
  const model = readTable(values);
  if (model.columns === 0) {
    return <EmptyState icon={<Table2 aria-hidden="true" />} title={s.empty} />;
  }
  const style = tableStyle(values.styling);
  // Without styling the browser's defaults apply, with a little padding so the cells can be read.
  const plainCell = style ? undefined : 'px-2 py-1 text-left align-top';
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
        style={style ? styleObject(style.table) : undefined}
      >
        {model.caption ? (
          <caption
            className={style ? undefined : 'text-left'}
            style={style ? styleObject(style.caption) : undefined}
          >
            {model.caption}
          </caption>
        ) : null}
        {model.head ? (
          <thead>
            <tr>
              {model.head.map((cell, index) => (
                <th
                  key={index}
                  scope="col"
                  className={plainCell}
                  style={style ? styleObject(style.cell, style.th) : undefined}
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {model.body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td
                  key={index}
                  className={plainCell}
                  style={
                    style
                      ? styleObject(style.cell, style.td, rowIndex % 2 === 1 ? style.stripe : [])
                      : undefined
                  }
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Warnings({ values }: { values: Options }) {
  const model = readTable(values);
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
        { label: s.html, text: buildHtml(readTable(values), values), filename: 'table.html' },
      ]}
      footer={(values) => <Warnings values={values} />}
    />
  );
}
