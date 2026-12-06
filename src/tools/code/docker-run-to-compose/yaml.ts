/**
 * A small YAML writer for the shapes a Compose file needs: mappings kept in
 * insertion order (Maps, so a key named __proto__ is an ordinary key), block
 * lists, flow lists for commands, and scalars quoted whenever YAML could read
 * them as anything but the string they are.
 */

export type Scalar = string | number | boolean;
export type Flow = { flow: string[] };
export type YamlValue = Scalar | Flow | YamlValue[] | YamlMap;
export type YamlMap = Map<string, YamlValue>;

const PLAIN = /^[A-Za-z0-9_./~+-][A-Za-z0-9_./~@%+=,:-]*$/;
// YAML 1.1 and 1.2 read these as booleans, nulls or numbers.
const AMBIGUOUS =
  /^(?:y|n|yes|no|on|off|true|false|null|~|[-+]?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?|0x[0-9a-f]+|0o[0-7]+|\.inf|-\.inf|\.nan)$/i;

export function scalar(value: Scalar): string {
  if (typeof value !== 'string') return String(value);
  // A colon is safe inside a plain scalar, except at the end or after a leading digit,
  // where YAML 1.1 reads "8080:80" as a base-60 number.
  const colonRisk = value.includes(':') && (/^[\d+-]/.test(value) || value.endsWith(':'));
  if (PLAIN.test(value) && !AMBIGUOUS.test(value) && !colonRisk && value !== '-') return value;
  return JSON.stringify(value);
}

function isFlow(value: YamlValue): value is Flow {
  return typeof value === 'object' && !Array.isArray(value) && !(value instanceof Map);
}

function isEmpty(value: YamlValue): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function emitMap(map: YamlMap, indent: string, out: string[], firstPrefix?: string): void {
  let first = true;
  for (const [key, value] of map) {
    if (isEmpty(value)) continue;
    const lead = first && firstPrefix !== undefined ? firstPrefix : indent;
    first = false;
    const name = scalar(key);
    if (value instanceof Map) {
      if (value.size === 0) out.push(`${lead}${name}: {}`);
      else {
        out.push(`${lead}${name}:`);
        emitMap(value, `${indent}  `, out);
      }
    } else if (Array.isArray(value)) {
      out.push(`${lead}${name}:`);
      emitList(value, `${indent}  `, out);
    } else if (isFlow(value)) {
      out.push(`${lead}${name}: [${value.flow.map((item) => JSON.stringify(item)).join(', ')}]`);
    } else {
      out.push(`${lead}${name}: ${scalar(value)}`);
    }
  }
}

function emitList(list: YamlValue[], indent: string, out: string[]): void {
  for (const item of list) {
    if (item instanceof Map) emitMap(item, `${indent}  `, out, `${indent}- `);
    else if (Array.isArray(item) || isFlow(item)) continue;
    else out.push(`${indent}- ${scalar(item)}`);
  }
}

export function toYaml(map: YamlMap): string {
  const out: string[] = [];
  emitMap(map, '', out);
  return `${out.join('\n')}\n`;
}
