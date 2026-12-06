/**
 * Cue text is kept in one small markup every format can express: plain characters, line
 * breaks, and `<i>`, `<b>`, `<u>` (always balanced). Colours, fonts, positions and karaoke
 * timing are dropped, because no common subset of the three formats can carry them.
 */

const KEPT = new Set(['i', 'b', 'u']);
const KEPT_TAG = /<(\/?)([ibu])>/g;
const ANY_TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)(?:[.\s][^<>]*)?>|<\d{1,6}:[\d:.]*>/g;

/** Closes what is left open, drops closes with no opener, ignores repeated opens. */
export function balanceTags(text: string): string {
  const open: string[] = [];
  let out = '';
  let last = 0;
  for (const match of text.matchAll(KEPT_TAG)) {
    out += text.slice(last, match.index);
    last = match.index + match[0].length;
    const name = match[2] ?? '';
    if (match[1] === '') {
      if (!open.includes(name)) {
        open.push(name);
        out += `<${name}>`;
      }
      continue;
    }
    const at = open.lastIndexOf(name);
    if (at < 0) continue;
    const above = open.splice(at);
    for (let k = above.length - 1; k >= 0; k -= 1) out += `</${above[k]}>`;
    for (const tag of above.slice(1)) {
      open.push(tag);
      out += `<${tag}>`;
    }
  }
  out += text.slice(last);
  for (let k = open.length - 1; k >= 0; k -= 1) out += `</${open[k]}>`;
  return out.replace(/<([ibu])><\/\1>/g, '');
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lrm: '‎',
  rlm: '‏',
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (typeof name === 'string') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : Number.parseInt(String(hex), 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
      ? String.fromCodePoint(code)
      : whole;
  });
}

function keepOnlyBasicTags(text: string): string {
  return text.replace(ANY_TAG, (whole, slash: string | undefined, name: string | undefined) => {
    const lower = name?.toLowerCase();
    return lower && KEPT.has(lower) ? `<${slash ?? ''}${lower}>` : '';
  });
}

/** SubRip cue text: HTML-like tags, sometimes ASS override blocks such as `{\an8}`. */
export function fromSrtText(lines: readonly string[]): string {
  const text = lines.join('\n').replace(/\{\\[^{}]*\}/g, '');
  return balanceTags(keepOnlyBasicTags(text));
}

/** WebVTT cue text: tags with classes, voices, inline timestamps, and character references. */
export function fromVttText(lines: readonly string[]): string {
  return balanceTags(decodeEntities(keepOnlyBasicTags(lines.join('\n'))));
}

/** ASS/SSA dialogue text: `{\…}` override blocks, `\N` breaks, drawings. */
export function fromAssText(text: string): string {
  let out = '';
  let drawing = false;
  // `\{` and `\}` are literal braces (toAssText writes them), never an override block. They are
  // split out on their own rather than with a lookbehind, which older Safari cannot parse.
  for (const part of text.split(/(\\[{}]|\{[^{}]*\})/)) {
    if (part.startsWith('{') && part.endsWith('}')) {
      for (const tag of part.matchAll(/\\([a-zA-Z]+)(\d*)/g)) {
        const name = tag[1] ?? '';
        const value = tag[2] ?? '';
        if (name === 'p') drawing = value !== '' && Number(value) > 0;
        else if (name === 'r') out += '</i></b></u>';
        else if (name === 'i' || name === 'u') out += value === '1' ? `<${name}>` : `</${name}>`;
        else if (name === 'b') {
          const weight = value === '' ? 0 : Number(value);
          out += weight === 1 || weight >= 500 ? '<b>' : '</b>';
        }
      }
      continue;
    }
    if (drawing) continue;
    out += part
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, ' ')
      .replace(/\\h/g, ' ')
      .replace(/\\([{}])/g, '$1');
  }
  const lines = balanceTags(out)
    .split('\n')
    .map((line) => line.trim());
  return lines.join('\n').trim();
}

/** Lines of a cue with nothing but whitespace removed: SRT and WebVTT end a cue at a blank line. */
function solidLines(text: string): string[] {
  return text.split('\n').filter((line) => line.replace(/<\/?[ibu]>/g, '').trim() !== '');
}

export function toSrtText(text: string): string {
  return solidLines(text)
    .map((line) => line.replace(/-->/g, '->'))
    .join('\n');
}

export function toVttText(text: string): string {
  return solidLines(text)
    .map((line) =>
      line
        .split(/(<\/?[ibu]>)/)
        .map((part, index) =>
          index % 2 === 1
            ? part
            : part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        )
        .join(''),
    )
    .join('\n');
}

export function toAssText(text: string): string {
  return text
    .replace(/[{}]/g, (c) => `\\${c}`)
    .replace(/<(\/?)([ibu])>/g, (_whole, slash: string, name: string) =>
      slash ? `{\\${name}0}` : `{\\${name}1}`,
    )
    .split('\n')
    .join('\\N');
}

/** The words alone: tags removed, each cue on one line. */
export function toPlainText(text: string): string {
  return text
    .replace(/<\/?[ibu]>/g, '')
    .split('\n')
    .map((line) => line.replace(/ /g, ' ').trim())
    .filter((line) => line !== '')
    .join(' ');
}
