import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { format: s.format, minify: s.minify }, 'format'),
  dialect: field.select(
    s.dialect,
    {
      sql: s.standardSql,
      postgresql: s.postgresql,
      mysql: s.mysql,
      mariadb: s.mariadb,
      sqlite: s.sqlite,
      transactsql: s.transactsql,
      bigquery: s.bigquery,
      plsql: s.plsql,
      snowflake: s.snowflake,
      redshift: s.redshift,
      spark: s.spark,
      duckdb: s.duckdb,
      trino: s.trino,
      db2: s.db2,
      hive: s.hive,
    },
    'sql',
  ),
  keywordCase: field.segmented(
    s.keywordCase,
    { preserve: s.asWritten, upper: s.upper, lower: s.lower },
    'upper',
    { when: (v) => v.mode === 'format' },
  ),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tabs }, '2', {
    when: (v) => v.mode === 'format',
  }),
  keepHints: field.toggle(s.keepHints, true, {
    help: s.keepHintsHelp,
    when: (v) => v.mode === 'minify',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Dialect = Options['dialect'];
