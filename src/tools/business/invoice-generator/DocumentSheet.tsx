'use client';

import type { DocumentView } from './logic';
import { s } from './strings';

/** The document itself, as it prints. Styled by SHEET_CSS. */
export function DocumentSheet({ view }: { view: DocumentView }) {
  return (
    <article className="bd-sheet" aria-label={view.title}>
      <div className="bd-head">
        <h3 className="bd-title">{view.title}</h3>
        {view.meta.length > 0 ? (
          <dl className="bd-meta">
            {view.meta.map((item) => (
              <div key={item.label} style={{ display: 'contents' }}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      {view.parties.length > 0 ? (
        <div className="bd-parties">
          {view.parties.map((party) => (
            <div key={party.label}>
              <p className="bd-label">{party.label}</p>
              <p className="bd-pre">{party.value.trim()}</p>
            </div>
          ))}
        </div>
      ) : null}

      {view.rows.length > 0 ? (
        <div className="bd-scroll" role="region" aria-label={s.tableLabel} tabIndex={0}>
          <table className="bd-table">
            <thead>
              <tr>
                {view.columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={column.numeric ? 'bd-num' : undefined}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.rows.map((cells, row) => (
                <tr key={row}>
                  {cells.map((cell, index) => (
                    <td
                      key={view.columns[index]!.key}
                      className={view.columns[index]!.numeric ? 'bd-num' : 'bd-desc'}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <table className="bd-totals">
        <tbody>
          {view.totals.map((row) => (
            <tr key={row.label} className={row.strong ? 'bd-strong' : undefined}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {view.reason ? (
        <div className="bd-block">
          <p className="bd-label">{view.reason.label}</p>
          <p className="bd-pre">{view.reason.value.trim()}</p>
        </div>
      ) : null}

      {view.notes ? (
        <div className="bd-block">
          <p className="bd-label">{view.notes.label}</p>
          <p className="bd-pre">{view.notes.value.trim()}</p>
        </div>
      ) : null}

      {view.acceptance ? (
        <div className="bd-block">
          <p className="bd-label">{s.acceptedBy}</p>
          <p className="bd-pre">{s.acceptanceNote}</p>
          <div className="bd-sign">
            {[s.acceptedBy, s.signature, s.signedDate].map((label) => (
              <div key={label}>
                <div className="bd-line" />
                <p className="bd-label">{label}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}
