import type { CSSProperties } from 'react';
import { monthName } from '@/engines/calendar-date';
import type { CalendarSheet, MonthSheet } from './logic';
import type { Options } from './options';
import { PRINT_GRID_MM } from './sheet-css';
import { s } from './strings';

/** Events written into one day's box before the rest are counted as "+n more". */
const EVENTS_PER_DAY = 3;

type ViewProps = { sheet: CalendarSheet; options: Options };

function WeekHeader({ label }: { label: string }) {
  return (
    <th scope="col" className="pc-wk">
      <abbr title={s.weekColumnLong}>{label}</abbr>
    </th>
  );
}

function MonthGrid({ month, sheet, options }: ViewProps & { month: MonthSheet }) {
  const rowMm = PRINT_GRID_MM[options.orientation] / month.weeks.length;
  return (
    <table className="pc-grid" style={{ '--pc-row': `${rowMm.toFixed(2)}mm` } as CSSProperties}>
      <thead>
        <tr>
          {options.weekNumbers ? <WeekHeader label={s.weekColumn} /> : null}
          {sheet.weekdays.map((name) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {month.weeks.map((week) => (
          <tr key={week.cells.find(Boolean)?.day}>
            {options.weekNumbers ? <td className="pc-wk">{week.isoWeek}</td> : null}
            {week.cells.map((cell, index) =>
              cell ? (
                <td key={cell.day}>
                  <div className="pc-day">{cell.day}</div>
                  {cell.events.slice(0, EVENTS_PER_DAY).map((text, position) => (
                    // Two events may share a name, so their place in the day is their identity.
                    <p key={position} className="pc-event">
                      {text}
                    </p>
                  ))}
                  {cell.events.length > EVENTS_PER_DAY ? (
                    <p className="pc-more">{s.moreEvents(cell.events.length - EVENTS_PER_DAY)}</p>
                  ) : null}
                </td>
              ) : (
                // Empty cells are fixed by their column.
                <td key={`out-${index}`} className="pc-out" />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MiniMonth({ month, sheet, options }: ViewProps & { month: MonthSheet }) {
  return (
    <table className="pc-mini">
      <caption>{month.title}</caption>
      <thead>
        <tr>
          {options.weekNumbers ? <WeekHeader label={s.weekColumn} /> : null}
          {sheet.weekdaysShort.map((short, index) => (
            <th key={sheet.weekdays[index]} scope="col" abbr={sheet.weekdays[index]}>
              <span aria-hidden="true">{short}</span>
              <span className="sr-only">{sheet.weekdays[index]}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {month.weeks.map((week) => (
          <tr key={week.cells.find(Boolean)?.day}>
            {options.weekNumbers ? <td className="pc-wk">{week.isoWeek}</td> : null}
            {week.cells.map((cell, index) =>
              cell ? (
                <td key={cell.day}>
                  {cell.events.length > 0 ? <span className="pc-mark">{cell.day}</span> : cell.day}
                </td>
              ) : (
                <td key={`out-${index}`} />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CalendarView({ sheet, options }: ViewProps) {
  const single = options.view === 'month' ? sheet.months[0] : undefined;
  return (
    <article className="pc-sheet" aria-label={sheet.title}>
      <h2 className="pc-title">{sheet.title}</h2>
      {single ? (
        <MonthGrid month={single} sheet={sheet} options={options} />
      ) : (
        <>
          <div className="pc-year">
            {sheet.months.map((month) => (
              <MiniMonth key={month.month} month={month} sheet={sheet} options={options} />
            ))}
          </div>
          {sheet.listed.length > 0 ? (
            <ul className="pc-list" aria-label={s.eventList}>
              {sheet.listed.map((event, index) => (
                // The list is sorted by date and may repeat a date, so the place is the identity.
                <li key={index}>
                  <b>{s.eventDate(event.day, monthName(event.month, undefined, 'short'))}</b>{' '}
                  {event.text}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </article>
  );
}
