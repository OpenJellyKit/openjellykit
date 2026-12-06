# time-zones

Time-zone arithmetic on the browser's own IANA database (`Intl`): no rule tables, no dependencies.
Instants are milliseconds since the Unix epoch; offsets are milliseconds ahead of UTC. Used by
`calc/world-clock`, `calc/time-zone-converter`, `calc/event-countdown` and their presets.

## Zones and wall time

| Export                               | Returns                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `UTC`, `DAY_MS`                      | `'UTC'`; milliseconds in a day.                                             |
| `isValidZone(zone)`                  | Whether this browser knows the zone.                                        |
| `localZone()`                        | The device's zone, or `UTC` when the browser will not say.                  |
| `supportedZones()`                   | Every zone the browser lists, sorted, UTC first (short list in old Safari). |
| `wallTime(zone, instant)`            | `{ year, month, day, hour, minute, second, weekday }` shown there.          |
| `offsetMs(zone, instant)`            | The zone's offset at that instant.                                          |
| `wallToInstant(zone, date, time)`    | `{ instant, kind: 'exact' \| 'gap' \| 'ambiguous', later? }`.               |
| `utcMs(year, month, day, h, m, s)`   | A wall time read as UTC, correct for years 0 to 99.                         |
| `daysBetween(a, b)`                  | Whole calendar days from one date to another.                               |
| `parseDate(text)`, `parseTime(text)` | `2026-07-01`, `14:30`; throw `ToolError` with a reason.                     |
| `formatDate`, `formatTime`           | `'2026-07-01'`, `'09:05'`.                                                  |
| `formatOffset(offset)`               | `'UTC+05:30'`, `'UTC−03:00'`, `'UTC'`.                                      |
| `formatDifference(difference)`       | `'+5:30 h'`, `'−3 h'`, `'0 h'`.                                             |
| `zoneCity(zone)`, `zoneLabel(zone)`  | `'Buenos Aires'`; `'Buenos Aires (America/Argentina)'`.                     |

## Clock changes and names

| Export                                       | Returns                                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `nextClockChange(zone, from, horizon?)`      | The first change of offset strictly after `from`, or `undefined` within `horizon` (default `CHANGE_HORIZON_MS`). |
| `previousClockChange(zone, from, horizon?)`  | The last change at or before `from`, or `undefined`.                                                             |
| `daylightSaving(zone, instant)`              | `{ observed, inEffect, offset, standardOffset, previous?, next? }`.                                              |
| `zoneNames(zone, instant, locale = 'en-US')` | `{ short?, long? }`: "CDT", "Central Daylight Time", as the browser names them.                                  |

A `ClockChange` is `{ instant, offsetBefore, offsetAfter, before, after }`: `before` is the wall
time as the clocks change on the old offset (02:00 when they spring forward), `after` the reading
on the new one (03:00).

- **Bounded.** A search samples the offset a week apart over at most a year and a day
  (`CHANGE_HORIZON_MS`), then finds the change to the second by bisection: about 75 lookups. A
  `horizon` is clamped to `MAX_CHANGE_HORIZON_MS` (ten years and ten days, about 520 lookups);
  `Infinity` means that maximum, and a negative or `NaN` horizon means none (`undefined`). Two
  changes less than a week apart that cancel out would be missed. Callers that ask every second
  should keep the result until `next.instant` (the world clock does).
- **Refusals.** All four throw a `ToolError` in words for a zone the browser does not know, and
  for a `from` or `instant` that is not a finite number or lies within a day of the ends of what
  a `Date` holds (beyond ±(8.64e15 ms − `DAY_MS`)), so that the wall time in every zone is still a
  date. A search stops at those same limits, so no result ever holds a field that is not a finite
  number.
- **Daylight saving** is `observed` when, within a year either side, one change goes forward and
  the other back. So a southern zone is `inEffect` in January, a zone that dropped daylight
  saving reads `observed: false` once its last change is behind it, and a one-off move of the
  offset (Moscow in 2014) is not called daylight saving.
- **Names.** Browsers often have no short name for a zone and give an offset instead ("GMT+9",
  and for some zones "GMT-6" where another browser says "CST"). Any name with a digit in it is
  treated as an offset and left out, so a caller shows the long name, or words, never a wrong
  abbreviation.
