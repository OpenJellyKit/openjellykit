/**
 * Text bodies: paragraphs, runs and body properties, each property taken
 * from the first place in the inheritance chain that sets it: the run or
 * paragraph itself, the shape's list styles, the layout placeholder's, the
 * master placeholder's, the shape style's font colour, and finally the
 * master's text styles and the presentation's defaults.
 */
import { BLACK, colorIn, firstGradientStop, type ColorContext } from './color';
import type {
  Alignment,
  Bullet,
  FeatureCounts,
  Paint,
  Spacing,
  TextFrame,
  TextParagraph,
  TextRun,
} from './model';
import { attr, child, intAttr, type El } from './xml';

export const EMU_PER_POINT = 12_700;
const emu = (value: number) => value / EMU_PER_POINT;

/** One list style (`a:lstStyle`, `p:titleStyle`…) as its nine levels, plus `a:defPPr`. */
export type LevelStyles = readonly (El | undefined)[];

export function levelStyles(list: El | undefined): LevelStyles {
  if (!list) return [];
  const fallback = child(list, 'a:defPPr');
  return Array.from({ length: 9 }, (_, index) => child(list, `a:lvl${index + 1}pPr`) ?? fallback);
}

export type TextContext = {
  colors: ColorContext;
  /** List styles nearest first: the shape's, then its layout and master placeholders'. */
  near: LevelStyles[];
  /** The shape style's font colour (`p:style/a:fontRef`), between near and far. */
  fontColor: Paint | null;
  /** Bold set by a table style for the cell. */
  styleBold?: boolean;
  /** The master's text style for this kind of text, then the presentation's defaults. */
  far: LevelStyles[];
  /** Body properties nearest first. */
  bodies: (El | undefined)[];
  slideNumber: number;
  features: FeatureCounts;
};

export function count(features: FeatureCounts, feature: keyof FeatureCounts, by = 1): void {
  features[feature] = (features[feature] ?? 0) + by;
}

const MONO =
  /courier|consolas|mono|menlo|lucida console|lucida sans typewriter|inconsolata|source code|fira code/i;
const SYMBOL_FONTS = /wingdings|webdings|symbol|marlett/i;

function firstAttr(sources: readonly (El | undefined)[], name: string): string | undefined {
  for (const source of sources) {
    const value = attr(source, name);
    if (value !== undefined) return value;
  }
  return undefined;
}

function firstChild(
  sources: readonly (El | undefined)[],
  names: readonly string[],
): El | undefined {
  for (const source of sources) {
    if (!source) continue;
    for (const item of source.children) if (names.includes(item.name)) return item;
  }
  return undefined;
}

function spacing(element: El | undefined, fallback: Spacing): Spacing {
  const percent = intAttr(child(element, 'a:spcPct'), 'val');
  if (percent !== undefined) return { lines: Math.max(0, percent / 100_000) };
  const points = intAttr(child(element, 'a:spcPts'), 'val');
  if (points !== undefined) return { points: Math.max(0, points / 100) };
  return fallback;
}

const ALIGN: Readonly<Record<string, Alignment>> = {
  l: 'left',
  ctr: 'center',
  r: 'right',
  just: 'justify',
  justLow: 'justify',
  dist: 'justify',
  thaiDist: 'justify',
};

function roman(value: number): string {
  const table: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rest = Math.min(Math.max(1, value), 3999);
  let out = '';
  for (const [amount, letters] of table) {
    while (rest >= amount) {
      out += letters;
      rest -= amount;
    }
  }
  return out;
}

function alpha(value: number): string {
  // a…z, then aa…zz, bbb…: how PowerPoint continues past z.
  // Capped at the largest start PowerPoint accepts: past it, the label grows a letter every 26 and would fill memory.
  const index = Math.min(Math.max(1, value), 32_767) - 1;
  const letter = String.fromCharCode(97 + (index % 26));
  return letter.repeat(Math.floor(index / 26) + 1);
}

/** The label of item `n` in an automatic numbering scheme (`arabicPeriod`, `romanUcParenR`…). */
export function numberLabel(scheme: string, n: number): string {
  let core: string;
  if (scheme.startsWith('roman')) core = roman(n);
  else if (scheme.startsWith('alpha')) core = alpha(n);
  else core = String(n);
  if (/^(?:roman|alpha)Uc/.test(scheme)) core = core.toUpperCase();
  if (scheme.endsWith('ParenBoth')) return `(${core})`;
  if (scheme.endsWith('ParenR')) return `${core})`;
  if (scheme.endsWith('Plain')) return core;
  if (scheme.endsWith('Minus')) return `- ${core} -`;
  return `${core}.`;
}

/** What a bullet character in a symbol font looks like, in characters a text font has. */
function symbolBullet(character: string): string {
  if ('§nq'.includes(character)) return '▪';
  if (character === '\u00d8') return '►';
  if (character === 'l') return '●';
  return '•';
}

type Counter = { scheme: string; start: number; n: number };

type RunSource = { rPr: El | undefined; text: string; link: boolean };

/** Runs of a paragraph in order: text runs, line breaks and fields. */
function paragraphRuns(paragraph: El, context: TextContext): RunSource[] {
  const result: RunSource[] = [];
  const visit = (items: readonly El[]) => {
    for (const item of items) {
      if (item.name === 'a:r' || item.name === 'a:fld') {
        const rPr = child(item, 'a:rPr');
        let text = child(item, 'a:t')?.text ?? '';
        if (item.name === 'a:fld' && attr(item, 'type') === 'slidenum')
          text = String(context.slideNumber);
        result.push({ rPr, text, link: child(rPr, 'a:hlinkClick') !== undefined });
      } else if (item.name === 'a:br') {
        result.push({ rPr: child(item, 'a:rPr'), text: '\n', link: false });
      } else if (item.name === 'mc:AlternateContent') {
        const choice = child(item, 'mc:Choice');
        if (choice && choice.children.some((part) => part.name === 'a14:m'))
          count(context.features, 'equation');
        const fallback = child(item, 'mc:Fallback');
        if (fallback) visit(fallback.children);
      } else if (item.name === 'a14:m') {
        count(context.features, 'equation');
      }
    }
  };
  visit(paragraph.children);
  return result;
}

function defaultsAt(lists: readonly LevelStyles[], level: number): (El | undefined)[] {
  return lists.map((list) => child(list[level], 'a:defRPr'));
}

function runPaint(
  rPr: El | undefined,
  near: (El | undefined)[],
  far: (El | undefined)[],
  context: TextContext,
  link: boolean,
  wordArt: { seen: boolean },
): Paint {
  const own = (element: El | undefined): Paint | null | undefined => {
    if (!element) return undefined;
    const solid = child(element, 'a:solidFill');
    if (solid) return colorIn(solid, context.colors);
    const gradient = child(element, 'a:gradFill');
    if (gradient) {
      wordArt.seen = true;
      return firstGradientStop(gradient, context.colors);
    }
    return undefined;
  };
  const explicit = own(rPr);
  if (explicit) return explicit;
  if (link) {
    const hyperlink = context.colors.theme.get(context.colors.map.get('hlink') ?? 'hlink');
    if (hyperlink) return { rgb: hyperlink, alpha: 1 };
  }
  for (const element of near) {
    const paint = own(element);
    if (paint) return paint;
  }
  if (context.fontColor) return context.fontColor;
  for (const element of far) {
    const paint = own(element);
    if (paint) return paint;
  }
  const text = context.colors.theme.get(context.colors.map.get('tx1') ?? 'dk1');
  return text ? { rgb: text, alpha: 1 } : BLACK;
}

function readParagraph(
  paragraph: El,
  context: TextContext,
  numbering: (Counter | undefined)[],
  wordArt: { seen: boolean },
): TextParagraph {
  const pPr = child(paragraph, 'a:pPr');
  const level = Math.min(8, Math.max(0, intAttr(pPr, 'lvl') ?? 0));
  const lists = [...context.near, ...context.far];
  const pSources = [pPr, ...lists.map((list) => list[level])];
  const nearDefaults = defaultsAt(context.near, level);
  const farDefaults = defaultsAt(context.far, level);
  const allDefaults = [...nearDefaults, ...farDefaults];

  const runs: TextRun[] = [];
  for (const source of paragraphRuns(paragraph, context)) {
    const sources = [source.rPr, ...allDefaults];
    if (source.rPr && (child(source.rPr, 'a:effectLst') || child(source.rPr, 'a:ln'))) {
      wordArt.seen = true;
    }
    const size = (intAttr(source.rPr, 'sz') ?? Number(firstAttr(allDefaults, 'sz') ?? 1800)) / 100;
    const boldAttr = firstAttr(sources, 'b');
    const bold =
      boldAttr !== undefined ? boldAttr === '1' || boldAttr === 'true' : context.styleBold === true;
    const italic = ['1', 'true'].includes(firstAttr(sources, 'i') ?? '0');
    const underline = (firstAttr(sources, 'u') ?? 'none') !== 'none' || source.link;
    const strike = ['sngStrike', 'dblStrike'].includes(firstAttr(sources, 'strike') ?? 'noStrike');
    const typeface = attr(firstChild(sources, ['a:latin']), 'typeface') ?? '';
    const caps = firstAttr(sources, 'cap') === 'all';
    const baseline = (intAttr(source.rPr, 'baseline') ?? 0) / 100_000;
    const paint = runPaint(source.rPr, nearDefaults, farDefaults, context, source.link, wordArt);
    runs.push({
      text: caps ? source.text.toUpperCase() : source.text,
      size: Number.isFinite(size) && size > 0 ? Math.min(size, 4000) : 18,
      bold,
      italic,
      mono: MONO.test(typeface),
      underline,
      strike,
      paint,
      baseline: Math.max(-1, Math.min(1, baseline)),
    });
  }

  const endSize =
    (intAttr(child(paragraph, 'a:endParaRPr'), 'sz') ??
      Number(firstAttr(allDefaults, 'sz') ?? 1800)) / 100;
  const hasText = runs.some((run) => run.text.trim() !== '');

  let bullet: Bullet | null = null;
  const bulletKind = firstChild(pSources, ['a:buNone', 'a:buChar', 'a:buAutoNum', 'a:buBlip']);
  // A paragraph ends the numbering of the levels below it; an unnumbered one also ends its own.
  if (hasText) {
    for (let deeper = level + 1; deeper < numbering.length; deeper += 1)
      numbering[deeper] = undefined;
    if (bulletKind?.name === 'a:buAutoNum') {
      const start = intAttr(bulletKind, 'startAt') ?? 1;
      const scheme = attr(bulletKind, 'type') ?? 'arabicPeriod';
      const previous = numbering[level];
      // A different scheme or starting number begins a new list.
      numbering[level] =
        previous && previous.scheme === scheme && previous.start === start
          ? { ...previous, n: previous.n + 1 }
          : { scheme, start, n: start };
    } else numbering[level] = undefined;
  }
  if (hasText && bulletKind && bulletKind.name !== 'a:buNone') {
    const first = runs.find((run) => run.text.trim() !== '') ?? runs[0];
    const font = attr(firstChild(pSources, ['a:buFont']), 'typeface') ?? '';
    let text: string;
    if (bulletKind.name === 'a:buAutoNum') {
      text = numberLabel(attr(bulletKind, 'type') ?? 'arabicPeriod', numbering[level]?.n ?? 1);
    } else if (bulletKind.name === 'a:buChar') {
      const character = attr(bulletKind, 'char') ?? '•';
      text = SYMBOL_FONTS.test(font) ? symbolBullet(character) : character;
    } else text = '•';
    const colorSource = firstChild(pSources, ['a:buClr', 'a:buClrTx']);
    const paint =
      (colorSource?.name === 'a:buClr' ? colorIn(colorSource, context.colors) : null) ??
      first?.paint ??
      BLACK;
    const sizeSource = firstChild(pSources, ['a:buSzPct', 'a:buSzPts', 'a:buSzTx']);
    const base = first?.size ?? endSize;
    const size =
      sizeSource?.name === 'a:buSzPct'
        ? (base * (intAttr(sizeSource, 'val') ?? 100_000)) / 100_000
        : sizeSource?.name === 'a:buSzPts'
          ? (intAttr(sizeSource, 'val') ?? base * 100) / 100
          : base;
    bullet = { text, paint, size: Math.max(1, Math.min(size, 4000)), bold: first?.bold ?? false };
  }

  return {
    runs,
    align: ALIGN[firstAttr(pSources, 'algn') ?? 'l'] ?? 'left',
    marginLeft: emu(Number(firstAttr(pSources, 'marL') ?? 0) || 0),
    indent: emu(Number(firstAttr(pSources, 'indent') ?? 0) || 0),
    bullet,
    lineSpacing: spacing(firstChild(pSources, ['a:lnSpc']), { lines: 1 }),
    spaceBefore: spacing(firstChild(pSources, ['a:spcBef']), { points: 0 }),
    spaceAfter: spacing(firstChild(pSources, ['a:spcAft']), { points: 0 }),
    endSize: Number.isFinite(endSize) && endSize > 0 ? Math.min(endSize, 4000) : 18,
  };
}

const VERTICAL = new Set(['vert', 'eaVert', 'mongolianVert', 'wordArtVert', 'wordArtVertRtl']);

/** A text body, or null when it holds no visible text. */
export function readTextFrame(
  txBody: El | undefined,
  context: TextContext,
  insets?: TextFrame['insets'],
  anchorOverride?: TextFrame['anchor'],
): TextFrame | null {
  if (!txBody) return null;
  const own = levelStyles(child(txBody, 'a:lstStyle'));
  const scoped: TextContext = { ...context, near: [own, ...context.near] };
  const wordArt = { seen: false };
  const numbering: (Counter | undefined)[] = [];
  const paragraphs = txBody.children
    .filter((item) => item.name === 'a:p')
    .map((paragraph) => readParagraph(paragraph, scoped, numbering, wordArt));
  if (!paragraphs.some((paragraph) => paragraph.runs.some((run) => run.text.trim() !== '')))
    return null;

  const bodies = [child(txBody, 'a:bodyPr'), ...context.bodies];
  const inset = (name: string, fallback: number) =>
    emu(Number(firstAttr(bodies, name) ?? fallback) || 0);
  const autofit = firstChild(bodies, ['a:normAutofit', 'a:spAutoFit', 'a:noAutofit']);
  const warp = firstChild(bodies, ['a:prstTxWarp']);
  if (warp && attr(warp, 'prst') !== 'textNoShape') wordArt.seen = true;
  if (wordArt.seen) count(context.features, 'wordArt');
  const anchor = firstAttr(bodies, 'anchor');
  const vert = firstAttr(bodies, 'vert') ?? 'horz';
  return {
    paragraphs,
    insets: insets ?? {
      left: Math.max(0, inset('lIns', 91_440)),
      top: Math.max(0, inset('tIns', 45_720)),
      right: Math.max(0, inset('rIns', 91_440)),
      bottom: Math.max(0, inset('bIns', 45_720)),
    },
    anchor: anchorOverride ?? (anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top'),
    wrap: firstAttr(bodies, 'wrap') !== 'none',
    fontScale:
      autofit?.name === 'a:normAutofit'
        ? Math.min(1, Math.max(0.05, (intAttr(autofit, 'fontScale') ?? 100_000) / 100_000))
        : 1,
    spacingReduction:
      autofit?.name === 'a:normAutofit'
        ? Math.min(0.9, Math.max(0, (intAttr(autofit, 'lnSpcReduction') ?? 0) / 100_000))
        : 0,
    rotation: vert === 'vert270' ? 270 : VERTICAL.has(vert) ? 90 : 0,
  };
}

/** Speaker notes as plain paragraphs: the text of the notes page's body placeholder. */
export function notesText(notes: El | undefined): string[] {
  const tree = child(child(notes, 'p:cSld'), 'p:spTree');
  const lines: string[] = [];
  for (const shape of tree?.children ?? []) {
    if (shape.name !== 'p:sp') continue;
    const ph = child(child(child(shape, 'p:nvSpPr'), 'p:nvPr'), 'p:ph');
    if (attr(ph, 'type') !== 'body') continue;
    for (const paragraph of child(shape, 'p:txBody')?.children ?? []) {
      if (paragraph.name !== 'a:p') continue;
      let text = '';
      for (const item of paragraph.children) {
        if (item.name === 'a:r' || item.name === 'a:fld') text += child(item, 'a:t')?.text ?? '';
        else if (item.name === 'a:br') text += '\n';
      }
      lines.push(text);
    }
  }
  while (lines.length > 0 && (lines[lines.length - 1] as string).trim() === '') lines.pop();
  while (lines.length > 0 && (lines[0] as string).trim() === '') lines.shift();
  return lines;
}
