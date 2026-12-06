import {
  csvToJson as readCsv,
  jsonToCsv as writeCsv,
  looksLikeFormula,
  uniqueHeaders,
  type Delimiter,
} from '@/engines/csv';
import type { CsvJsonOptions } from './options';
import { s } from './strings';

export type { CsvJsonOptions, Delimiter };
export { looksLikeFormula, uniqueHeaders };

export type ConversionResult = { output: string; summary: string };

/*
 * Parsing and writing belong to the CSV engine. This module chooses the
 * direction and puts the engine's facts into the sentence shown under the
 * result.
 */

export async function csvToJson(csv: string, options: CsvJsonOptions): Promise<ConversionResult> {
  const result = await readCsv(csv, options);
  if (result.columns === null) {
    return { output: result.output, summary: s.rowsConverted(result.rows, result.delimiter) };
  }
  const summary = s.tableConverted(result.rows, result.columns, result.delimiter);
  return {
    output: result.output,
    summary: result.ragged > 0 ? `${summary} ${s.raggedRows(result.ragged)}` : summary,
  };
}

export async function jsonToCsv(json: string, options: CsvJsonOptions): Promise<ConversionResult> {
  const result = await writeCsv(json, options);
  const summary =
    result.columns === null
      ? s.rowsWritten(result.rows)
      : s.tableWritten(result.rows, result.columns);
  return {
    output: result.output,
    summary: result.escaped > 0 ? `${summary} ${s.formulasEscaped(result.escaped)}` : summary,
  };
}

export function convertCsvJson(input: string, options: CsvJsonOptions): Promise<ConversionResult> {
  return options.direction === 'csv-to-json'
    ? csvToJson(input, options)
    : jsonToCsv(input, options);
}
