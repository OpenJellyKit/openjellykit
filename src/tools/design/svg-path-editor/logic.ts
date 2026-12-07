import { code } from '@/lib/strings';
import { s } from './strings';

export type CommandLetter =
  | 'M'
  | 'm'
  | 'L'
  | 'l'
  | 'H'
  | 'h'
  | 'V'
  | 'v'
  | 'C'
  | 'c'
  | 'S'
  | 's'
  | 'Q'
  | 'q'
  | 'T'
  | 't'
  | 'A'
  | 'a'
  | 'Z'
  | 'z';

export interface PathCommand {
  type: CommandLetter;
  values: number[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export type DragRole = 'end' | 'cp1' | 'cp2';

export interface ControlHandle {
  commandIndex: number;
  role: 'cp1' | 'cp2';
  anchor: Point;
  handle: Point;
}

export interface AnchorPoint {
  commandIndex: number;
  type: CommandLetter;
  point: Point;
}

export interface ResolvedSegment {
  index: number;
  type: CommandLetter;
  start: Point;
  end: Point;
  segmentD: string;
}

export interface PathAnalysis {
  segments: ResolvedSegment[];
  anchors: AnchorPoint[];
  handles: ControlHandle[];
  bounds: Bounds;
  subpaths: number;
  length: number;
}

export interface ParseResult {
  commands: PathCommand[];
  errors: string[];
}

export interface FormatOptions {
  precision: number;
  minify: boolean;
}

export interface PresetPath {
  id: 'heart' | 'sparkle' | 'wave' | 'badge';
  label: string;
  d: string;
}

export const PRESETS: readonly PresetPath[] = [
  {
    id: 'heart',
    label: s.presetHeart,
    d: code`M 50 86 C 50 86 12 60 12 34 C 12 18 24 10 36 10 C 44 10 50 16 50 22 C 50 16 56 10 64 10 C 76 10 88 18 88 34 C 88 60 50 86 50 86 Z`,
  },
  {
    id: 'sparkle',
    label: s.presetSparkle,
    d: code`M 50 6 Q 52 44 94 50 Q 52 56 50 94 Q 48 56 6 50 Q 48 44 50 6 Z`,
  },
  {
    id: 'wave',
    label: s.presetWave,
    d: code`M 4 56 C 22 18 42 18 60 56 S 98 94 116 56 S 154 18 172 56`,
  },
  {
    id: 'badge',
    label: s.presetBadge,
    d: code`M 28 16 H 72 A 16 16 0 0 1 88 32 V 56 A 16 16 0 0 1 72 72 H 46 L 28 86 V 72 A 16 16 0 0 1 12 56 V 32 A 16 16 0 0 1 28 16 Z`,
  },
];

const COMMAND_NAMES: Record<CommandLetter, string> = {
  M: s.cmdM,
  m: s.cmdm,
  L: s.cmdL,
  l: s.cmdl,
  H: s.cmdH,
  h: s.cmdh,
  V: s.cmdV,
  v: s.cmdv,
  C: s.cmdC,
  c: s.cmdc,
  S: s.cmdS,
  s: s.cmds,
  Q: s.cmdQ,
  q: s.cmdq,
  T: s.cmdT,
  t: s.cmdt,
  A: s.cmdA,
  a: s.cmda,
  Z: s.cmdZ,
  z: s.cmdz,
};

export function getCommandName(type: CommandLetter): string {
  return COMMAND_NAMES[type];
}

const ARG_COUNTS: Record<CommandLetter, number> = {
  M: 2,
  m: 2,
  L: 2,
  l: 2,
  H: 1,
  h: 1,
  V: 1,
  v: 1,
  C: 6,
  c: 6,
  S: 4,
  s: 4,
  Q: 4,
  q: 4,
  T: 2,
  t: 2,
  A: 7,
  a: 7,
  Z: 0,
  z: 0,
};

const COMMAND_SET = new Set<string>(Object.keys(ARG_COUNTS));

export function isRelativeCommand(type: CommandLetter): boolean {
  return type === type.toLowerCase();
}

export function getParamLabels(type: CommandLetter): readonly string[] {
  switch (type) {
    case 'M':
    case 'L':
    case 'T':
      return [s.paramX, s.paramY];
    case 'm':
    case 'l':
    case 't':
      return [s.paramDx, s.paramDy];
    case 'H':
      return [s.paramX];
    case 'h':
      return [s.paramDx];
    case 'V':
      return [s.paramY];
    case 'v':
      return [s.paramDy];
    case 'C':
      return [s.paramX1, s.paramY1, s.paramX2, s.paramY2, s.paramX, s.paramY];
    case 'c':
      return [s.paramDx1, s.paramDy1, s.paramDx2, s.paramDy2, s.paramDx, s.paramDy];
    case 'S':
      return [s.paramX2, s.paramY2, s.paramX, s.paramY];
    case 's':
      return [s.paramDx2, s.paramDy2, s.paramDx, s.paramDy];
    case 'Q':
      return [s.paramX1, s.paramY1, s.paramX, s.paramY];
    case 'q':
      return [s.paramDx1, s.paramDy1, s.paramDx, s.paramDy];
    case 'A':
      return [s.paramRx, s.paramRy, s.paramRot, s.paramLarge, s.paramSweep, s.paramX, s.paramY];
    case 'a':
      return [s.paramRx, s.paramRy, s.paramRot, s.paramLarge, s.paramSweep, s.paramDx, s.paramDy];
    case 'Z':
    case 'z':
      return [];
  }
}

export function extractPathData(raw: string): {
  pathData: string;
  extractedFromSvg: boolean;
  foundPath: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { pathData: '', extractedFromSvg: false, foundPath: false };
  }

  const looksLikeMarkup =
    trimmed.includes('<') && /<(?:svg|path|g|clippath|symbol)\b/i.test(trimmed);
  if (looksLikeMarkup) {
    const pathMatch = /<path\b[^>]*?\bd\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(trimmed);
    const extracted = pathMatch?.[1] ?? pathMatch?.[2];
    if (extracted !== undefined) {
      return { pathData: extracted.trim(), extractedFromSvg: true, foundPath: true };
    }
    return { pathData: '', extractedFromSvg: true, foundPath: false };
  }

  const attrMatch = /^\s*d\s*=\s*(?:"([^"]*)"|'([^']*)')\s*$/i.exec(trimmed);
  if (attrMatch) {
    const extracted = (attrMatch[1] ?? attrMatch[2] ?? '').trim();
    return { pathData: extracted, extractedFromSvg: false, foundPath: true };
  }

  return { pathData: trimmed, extractedFromSvg: false, foundPath: true };
}

function skipSeparators(input: string, index: number): number {
  let i = index;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
      i += 1;
    } else {
      break;
    }
  }
  return i;
}

const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;

function readNumber(input: string, index: number): { value: number; next: number } | null {
  const slice = input.slice(index);
  const match = NUMBER_RE.exec(slice);
  if (!match) return null;
  const raw = match[0];
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return { value, next: index + raw.length };
}

function readFlag(input: string, index: number): { value: number; next: number } | null {
  const ch = input[index];
  if (ch === '0' || ch === '1') {
    return { value: ch === '1' ? 1 : 0, next: index + 1 };
  }
  return null;
}

export function parseSvgPath(input: string): ParseResult {
  const commands: PathCommand[] = [];
  const errors: string[] = [];

  let i = skipSeparators(input, 0);
  let activeCmd: CommandLetter | null = null;

  while (i < input.length) {
    const ch = input[i] ?? '';

    if (COMMAND_SET.has(ch)) {
      activeCmd = ch as CommandLetter;
      i += 1;
      i = skipSeparators(input, i);

      if (activeCmd === 'Z' || activeCmd === 'z') {
        commands.push({ type: activeCmd, values: [] });
        activeCmd = null;
        continue;
      }

      const nextCh = input[i];
      if (nextCh === undefined || COMMAND_SET.has(nextCh)) {
        errors.push(s.errIncompleteCommand(activeCmd, ARG_COUNTS[activeCmd], 0));
        activeCmd = null;
        continue;
      }
    } else if (!activeCmd) {
      const badToken = readNumber(input, i);
      if (badToken) {
        errors.push(s.errMissingCommand(i + 1));
        i = skipSeparators(input, badToken.next);
      } else {
        errors.push(s.errUnexpectedToken(ch, i + 1));
        i = skipSeparators(input, i + 1);
      }
      continue;
    }

    const expected = ARG_COUNTS[activeCmd];
    const values: number[] = [];
    let failed = false;

    for (let argIdx = 0; argIdx < expected; argIdx += 1) {
      i = skipSeparators(input, i);
      const isArcFlag = (activeCmd === 'A' || activeCmd === 'a') && (argIdx === 3 || argIdx === 4);

      if (isArcFlag) {
        const flag = readFlag(input, i);
        if (!flag) {
          errors.push(s.errInvalidArcFlag(i + 1));
          failed = true;
          break;
        }
        values.push(flag.value);
        i = flag.next;
      } else {
        const num = readNumber(input, i);
        if (!num) {
          errors.push(s.errIncompleteCommand(activeCmd, expected, values.length));
          failed = true;
          break;
        }
        values.push(num.value);
        i = num.next;
      }
    }

    if (failed) {
      // Advance past the offending character to guarantee progress
      if (i < input.length && !COMMAND_SET.has(input[i] ?? '')) {
        i = skipSeparators(input, i + 1);
      }
      activeCmd = null;
      continue;
    }

    commands.push({ type: activeCmd, values });
    i = skipSeparators(input, i);

    if (activeCmd === 'M') {
      activeCmd = 'L';
    } else if (activeCmd === 'm') {
      activeCmd = 'l';
    }
  }

  return { commands, errors };
}

export function roundNum(value: number, precision: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** Math.max(0, Math.min(6, precision));
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatNum(value: number, precision: number, minify: boolean): string {
  const rounded = roundNum(value, precision);
  let str = rounded.toFixed(precision);
  if (precision > 0) {
    str = str.replace(/\.?0+$/, '');
  }
  if (str === '-0' || str === '') str = '0';
  if (minify) {
    if (str.startsWith('0.')) {
      str = str.slice(1);
    } else if (str.startsWith('-0.')) {
      str = `-${str.slice(2)}`;
    }
  }
  return str;
}

function appendMinifiedNumber(acc: string, token: string, prevHadDecimal: boolean): string {
  if (!acc) return token;
  if (token.startsWith('-')) return acc + token;
  if (token.startsWith('.') && prevHadDecimal) return acc + token;
  return `${acc} ${token}`;
}

export function formatPath(commands: readonly PathCommand[], opts: FormatOptions): string {
  const { precision, minify } = opts;

  if (!minify) {
    return commands
      .map((cmd) => {
        if (cmd.values.length === 0) return cmd.type;
        const nums = cmd.values.map((v, idx) => {
          const isArcFlag = (cmd.type === 'A' || cmd.type === 'a') && (idx === 3 || idx === 4);
          return isArcFlag ? String(v ? 1 : 0) : formatNum(v, precision, false);
        });
        return `${cmd.type} ${nums.join(' ')}`;
      })
      .join(' ');
  }

  let out = '';
  let prevType: CommandLetter | null = null;

  for (const cmd of commands) {
    const canOmitLetter =
      prevType !== null &&
      cmd.type !== 'Z' &&
      cmd.type !== 'z' &&
      ((prevType === cmd.type && cmd.type !== 'M' && cmd.type !== 'm') ||
        (prevType === 'M' && cmd.type === 'L') ||
        (prevType === 'm' && cmd.type === 'l'));

    if (!canOmitLetter) {
      out += cmd.type;
    }

    if (cmd.type === 'A' || cmd.type === 'a') {
      const rx = formatNum(cmd.values[0] ?? 0, precision, true);
      const ry = formatNum(cmd.values[1] ?? 0, precision, true);
      const rot = formatNum(cmd.values[2] ?? 0, precision, true);
      const lg = cmd.values[3] ? '1' : '0';
      const sw = cmd.values[4] ? '1' : '0';
      const x = formatNum(cmd.values[5] ?? 0, precision, true);
      const y = formatNum(cmd.values[6] ?? 0, precision, true);

      let seg = '';
      seg = appendMinifiedNumber(seg, rx, false);
      seg = appendMinifiedNumber(seg, ry, rx.includes('.'));
      seg = appendMinifiedNumber(seg, rot, ry.includes('.'));
      seg = appendMinifiedNumber(seg, lg, rot.includes('.'));
      // Compact arc flags directly per SVG path grammar
      seg += sw;
      seg += x;
      seg = appendMinifiedNumber(seg, y, x.includes('.'));

      if (canOmitLetter && !seg.startsWith('-') && !(seg.startsWith('.') && out.includes('.'))) {
        out += ` ${seg}`;
      } else {
        out += seg;
      }
    } else if (cmd.values.length > 0) {
      let seg = '';
      let prevToken = '';
      for (const v of cmd.values) {
        const tok = formatNum(v, precision, true);
        if (!seg) {
          seg = tok;
        } else {
          seg = appendMinifiedNumber(seg, tok, prevToken.includes('.'));
        }
        prevToken = tok;
      }

      if (canOmitLetter) {
        const prevSlice = out.slice(Math.max(0, out.lastIndexOf(' ') + 1));
        const needsSpace =
          !seg.startsWith('-') && !(seg.startsWith('.') && prevSlice.includes('.'));
        out += needsSpace ? ` ${seg}` : seg;
      } else {
        out += seg;
      }
    }

    prevType = cmd.type;
  }

  return out;
}

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

function quadAt(p0: number, p1: number, p2: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * p0 + 2 * mt * t * p1 + t * t * p2;
}

function sampleArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number,
  steps = 24,
): Point[] {
  if ((x1 === x2 && y1 === y2) || rxIn === 0 || ryIn === 0) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }

  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;

  const lambda = x1p2 / rx2 + y1p2 / ry2;
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const num = Math.max(0, rxSq * rySq - rxSq * y1p2 - rySq * x1p2);
  const den = rxSq * y1p2 + rySq * x1p2;
  const coef = (largeArc === sweep ? -1 : 1) * (den === 0 ? 0 : Math.sqrt(num / den));

  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const angleBetween = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const ratio = len === 0 ? 1 : Math.max(-1, Math.min(1, dot / len));
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    return sign * Math.acos(ratio);
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = angleBetween(1, 0, ux, uy);
  let dTheta = angleBetween(ux, uy, vx, vy);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const points: Point[] = [];
  for (let sIdx = 0; sIdx <= steps; sIdx += 1) {
    const angle = theta1 + (dTheta * sIdx) / steps;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    points.push({
      x: cx + cosPhi * rx * cosA - sinPhi * ry * sinA,
      y: cy + sinPhi * rx * cosA + cosPhi * ry * sinA,
    });
  }
  return points;
}

function polylineLength(pts: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

export function analyzePath(commands: readonly PathCommand[]): PathAnalysis {
  const segments: ResolvedSegment[] = [];
  const anchors: AnchorPoint[] = [];
  const handles: ControlHandle[] = [];

  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCubicCtrl: Point | null = null;
  let lastQuadCtrl: Point | null = null;
  let subpaths = 0;
  let length = 0;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePoint = (p: Point) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };

  commands.forEach((cmd, index) => {
    const start: Point = { x: cx, y: cy };
    const v = cmd.values;
    const rel = isRelativeCommand(cmd.type);
    const upper = cmd.type.toUpperCase();
    let end: Point = { x: cx, y: cy };
    let segmentD = '';

    switch (upper) {
      case 'M': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const ny = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        end = { x: nx, y: ny };
        sx = nx;
        sy = ny;
        subpaths += 1;
        includePoint(end);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${nx} ${ny}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case 'L': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const ny = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        end = { x: nx, y: ny };
        includePoint(start);
        includePoint(end);
        length += Math.hypot(nx - cx, ny - cy);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${cx} ${cy} L ${nx} ${ny}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case 'H': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        end = { x: nx, y: cy };
        includePoint(start);
        includePoint(end);
        length += Math.abs(nx - cx);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${cx} ${cy} L ${nx} ${cy}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case 'V': {
        const ny = rel ? cy + (v[0] ?? 0) : (v[0] ?? 0);
        end = { x: cx, y: ny };
        includePoint(start);
        includePoint(end);
        length += Math.abs(ny - cy);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${cx} ${cy} L ${cx} ${ny}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case 'C': {
        const x1 = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const y1 = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        const x2 = rel ? cx + (v[2] ?? 0) : (v[2] ?? 0);
        const y2 = rel ? cy + (v[3] ?? 0) : (v[3] ?? 0);
        const nx = rel ? cx + (v[4] ?? 0) : (v[4] ?? 0);
        const ny = rel ? cy + (v[5] ?? 0) : (v[5] ?? 0);
        end = { x: nx, y: ny };
        const pts: Point[] = [];
        const steps = 20;
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps;
          const pt = {
            x: cubicAt(cx, x1, x2, nx, t),
            y: cubicAt(cy, y1, y2, ny, t),
          };
          pts.push(pt);
          includePoint(pt);
        }
        length += polylineLength(pts);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        handles.push(
          { commandIndex: index, role: 'cp1', anchor: start, handle: { x: x1, y: y1 } },
          { commandIndex: index, role: 'cp2', anchor: end, handle: { x: x2, y: y2 } },
        );
        segmentD = code`M ${cx} ${cy} C ${x1} ${y1} ${x2} ${y2} ${nx} ${ny}`;
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        break;
      }
      case 'S': {
        const x1 = lastCubicCtrl ? 2 * cx - lastCubicCtrl.x : cx;
        const y1 = lastCubicCtrl ? 2 * cy - lastCubicCtrl.y : cy;
        const x2 = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const y2 = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        const nx = rel ? cx + (v[2] ?? 0) : (v[2] ?? 0);
        const ny = rel ? cy + (v[3] ?? 0) : (v[3] ?? 0);
        end = { x: nx, y: ny };
        const pts: Point[] = [];
        const steps = 20;
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps;
          const pt = {
            x: cubicAt(cx, x1, x2, nx, t),
            y: cubicAt(cy, y1, y2, ny, t),
          };
          pts.push(pt);
          includePoint(pt);
        }
        length += polylineLength(pts);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        handles.push({ commandIndex: index, role: 'cp2', anchor: end, handle: { x: x2, y: y2 } });
        segmentD = code`M ${cx} ${cy} C ${x1} ${y1} ${x2} ${y2} ${nx} ${ny}`;
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        break;
      }
      case 'Q': {
        const x1 = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const y1 = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        const nx = rel ? cx + (v[2] ?? 0) : (v[2] ?? 0);
        const ny = rel ? cy + (v[3] ?? 0) : (v[3] ?? 0);
        end = { x: nx, y: ny };
        const pts: Point[] = [];
        const steps = 16;
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps;
          const pt = {
            x: quadAt(cx, x1, nx, t),
            y: quadAt(cy, y1, ny, t),
          };
          pts.push(pt);
          includePoint(pt);
        }
        length += polylineLength(pts);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        handles.push({ commandIndex: index, role: 'cp1', anchor: start, handle: { x: x1, y: y1 } });
        segmentD = code`M ${cx} ${cy} Q ${x1} ${y1} ${nx} ${ny}`;
        lastQuadCtrl = { x: x1, y: y1 };
        lastCubicCtrl = null;
        break;
      }
      case 'T': {
        const x1 = lastQuadCtrl ? 2 * cx - lastQuadCtrl.x : cx;
        const y1 = lastQuadCtrl ? 2 * cy - lastQuadCtrl.y : cy;
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const ny = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        end = { x: nx, y: ny };
        const pts: Point[] = [];
        const steps = 16;
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps;
          const pt = {
            x: quadAt(cx, x1, nx, t),
            y: quadAt(cy, y1, ny, t),
          };
          pts.push(pt);
          includePoint(pt);
        }
        length += polylineLength(pts);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${cx} ${cy} Q ${x1} ${y1} ${nx} ${ny}`;
        lastQuadCtrl = { x: x1, y: y1 };
        lastCubicCtrl = null;
        break;
      }
      case 'A': {
        const rx = v[0] ?? 0;
        const ry = v[1] ?? 0;
        const rot = v[2] ?? 0;
        const lg = v[3] ? 1 : 0;
        const sw = v[4] ? 1 : 0;
        const nx = rel ? cx + (v[5] ?? 0) : (v[5] ?? 0);
        const ny = rel ? cy + (v[6] ?? 0) : (v[6] ?? 0);
        end = { x: nx, y: ny };
        const pts = sampleArc(cx, cy, rx, ry, rot, lg, sw, nx, ny);
        for (const pt of pts) includePoint(pt);
        length += polylineLength(pts);
        anchors.push({ commandIndex: index, type: cmd.type, point: end });
        segmentD = code`M ${cx} ${cy} A ${rx} ${ry} ${rot} ${lg} ${sw} ${nx} ${ny}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case 'Z': {
        end = { x: sx, y: sy };
        length += Math.hypot(sx - cx, sy - cy);
        segmentD = code`M ${cx} ${cy} L ${sx} ${sy}`;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
    }

    segments.push({ index, type: cmd.type, start, end, segmentD });
    cx = end.x;
    cy = end.y;
  });

  const hasBounds = Number.isFinite(minX) && Number.isFinite(minY);
  const bounds: Bounds = hasBounds
    ? {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY,
      }
    : { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };

  return { segments, anchors, handles, bounds, subpaths, length };
}

export function toAbsolute(commands: readonly PathCommand[]): PathCommand[] {
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  return commands.map((cmd) => {
    const v = cmd.values;
    const rel = isRelativeCommand(cmd.type);
    const upper = cmd.type.toUpperCase() as CommandLetter;

    switch (upper) {
      case 'M': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const ny = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        return { type: 'M', values: [nx, ny] };
      }
      case 'L':
      case 'T': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const ny = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        cx = nx;
        cy = ny;
        return { type: upper, values: [nx, ny] };
      }
      case 'H': {
        const nx = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        cx = nx;
        return { type: 'H', values: [nx] };
      }
      case 'V': {
        const ny = rel ? cy + (v[0] ?? 0) : (v[0] ?? 0);
        cy = ny;
        return { type: 'V', values: [ny] };
      }
      case 'C': {
        const x1 = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const y1 = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        const x2 = rel ? cx + (v[2] ?? 0) : (v[2] ?? 0);
        const y2 = rel ? cy + (v[3] ?? 0) : (v[3] ?? 0);
        const nx = rel ? cx + (v[4] ?? 0) : (v[4] ?? 0);
        const ny = rel ? cy + (v[5] ?? 0) : (v[5] ?? 0);
        cx = nx;
        cy = ny;
        return { type: 'C', values: [x1, y1, x2, y2, nx, ny] };
      }
      case 'S':
      case 'Q': {
        const x1 = rel ? cx + (v[0] ?? 0) : (v[0] ?? 0);
        const y1 = rel ? cy + (v[1] ?? 0) : (v[1] ?? 0);
        const nx = rel ? cx + (v[2] ?? 0) : (v[2] ?? 0);
        const ny = rel ? cy + (v[3] ?? 0) : (v[3] ?? 0);
        cx = nx;
        cy = ny;
        return { type: upper, values: [x1, y1, nx, ny] };
      }
      case 'A': {
        const rx = v[0] ?? 0;
        const ry = v[1] ?? 0;
        const rot = v[2] ?? 0;
        const lg = v[3] ? 1 : 0;
        const sw = v[4] ? 1 : 0;
        const nx = rel ? cx + (v[5] ?? 0) : (v[5] ?? 0);
        const ny = rel ? cy + (v[6] ?? 0) : (v[6] ?? 0);
        cx = nx;
        cy = ny;
        return { type: 'A', values: [rx, ry, rot, lg, sw, nx, ny] };
      }
      case 'Z': {
        cx = sx;
        cy = sy;
        return { type: 'Z', values: [] };
      }
      default:
        return { type: upper, values: [...v] };
    }
  });
}

function applyCasePattern(
  absCommands: readonly PathCommand[],
  caseFlags: readonly boolean[],
): PathCommand[] {
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  return absCommands.map((cmd, idx) => {
    const wantRel = caseFlags[idx] ?? false;
    const v = cmd.values;
    const lower = cmd.type.toLowerCase() as CommandLetter;

    switch (cmd.type) {
      case 'M': {
        const nx = v[0] ?? 0;
        const ny = v[1] ?? 0;
        const out: PathCommand = wantRel
          ? { type: 'm', values: [nx - cx, ny - cy] }
          : { type: 'M', values: [nx, ny] };
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        return out;
      }
      case 'L':
      case 'T': {
        const nx = v[0] ?? 0;
        const ny = v[1] ?? 0;
        const out: PathCommand = wantRel
          ? { type: lower, values: [nx - cx, ny - cy] }
          : { type: cmd.type, values: [nx, ny] };
        cx = nx;
        cy = ny;
        return out;
      }
      case 'H': {
        const nx = v[0] ?? 0;
        const out: PathCommand = wantRel
          ? { type: 'h', values: [nx - cx] }
          : { type: 'H', values: [nx] };
        cx = nx;
        return out;
      }
      case 'V': {
        const ny = v[0] ?? 0;
        const out: PathCommand = wantRel
          ? { type: 'v', values: [ny - cy] }
          : { type: 'V', values: [ny] };
        cy = ny;
        return out;
      }
      case 'C': {
        const x1 = v[0] ?? 0;
        const y1 = v[1] ?? 0;
        const x2 = v[2] ?? 0;
        const y2 = v[3] ?? 0;
        const nx = v[4] ?? 0;
        const ny = v[5] ?? 0;
        const out: PathCommand = wantRel
          ? { type: 'c', values: [x1 - cx, y1 - cy, x2 - cx, y2 - cy, nx - cx, ny - cy] }
          : { type: 'C', values: [x1, y1, x2, y2, nx, ny] };
        cx = nx;
        cy = ny;
        return out;
      }
      case 'S':
      case 'Q': {
        const x1 = v[0] ?? 0;
        const y1 = v[1] ?? 0;
        const nx = v[2] ?? 0;
        const ny = v[3] ?? 0;
        const out: PathCommand = wantRel
          ? { type: lower, values: [x1 - cx, y1 - cy, nx - cx, ny - cy] }
          : { type: cmd.type, values: [x1, y1, nx, ny] };
        cx = nx;
        cy = ny;
        return out;
      }
      case 'A': {
        const rx = v[0] ?? 0;
        const ry = v[1] ?? 0;
        const rot = v[2] ?? 0;
        const lg = v[3] ? 1 : 0;
        const sw = v[4] ? 1 : 0;
        const nx = v[5] ?? 0;
        const ny = v[6] ?? 0;
        const out: PathCommand = wantRel
          ? { type: 'a', values: [rx, ry, rot, lg, sw, nx - cx, ny - cy] }
          : { type: 'A', values: [rx, ry, rot, lg, sw, nx, ny] };
        cx = nx;
        cy = ny;
        return out;
      }
      case 'Z': {
        cx = sx;
        cy = sy;
        return { type: wantRel ? 'z' : 'Z', values: [] };
      }
      default:
        return cmd;
    }
  });
}

export function toRelative(commands: readonly PathCommand[]): PathCommand[] {
  const abs = toAbsolute(commands);
  const flags = abs.map((cmd, idx) => {
    if (idx === 0 && cmd.type === 'M') return false;
    return true;
  });
  return applyCasePattern(abs, flags);
}

export function toggleCommandCase(commands: readonly PathCommand[], index: number): PathCommand[] {
  const abs = toAbsolute(commands);
  const flags = commands.map((cmd, idx) =>
    idx === index ? !isRelativeCommand(cmd.type) : isRelativeCommand(cmd.type),
  );
  return applyCasePattern(abs, flags);
}

export function translatePath(
  commands: readonly PathCommand[],
  dx: number,
  dy: number,
): PathCommand[] {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    return commands.map((c) => ({ type: c.type, values: [...c.values] }));
  }
  const caseFlags = commands.map((c) => isRelativeCommand(c.type));
  const abs = toAbsolute(commands).map((cmd): PathCommand => {
    const v = cmd.values;
    switch (cmd.type) {
      case 'M':
      case 'L':
      case 'T':
        return { type: cmd.type, values: [(v[0] ?? 0) + dx, (v[1] ?? 0) + dy] };
      case 'H':
        return { type: 'H', values: [(v[0] ?? 0) + dx] };
      case 'V':
        return { type: 'V', values: [(v[0] ?? 0) + dy] };
      case 'C':
        return {
          type: 'C',
          values: [
            (v[0] ?? 0) + dx,
            (v[1] ?? 0) + dy,
            (v[2] ?? 0) + dx,
            (v[3] ?? 0) + dy,
            (v[4] ?? 0) + dx,
            (v[5] ?? 0) + dy,
          ],
        };
      case 'S':
      case 'Q':
        return {
          type: cmd.type,
          values: [(v[0] ?? 0) + dx, (v[1] ?? 0) + dy, (v[2] ?? 0) + dx, (v[3] ?? 0) + dy],
        };
      case 'A':
        return {
          type: 'A',
          values: [
            v[0] ?? 0,
            v[1] ?? 0,
            v[2] ?? 0,
            v[3] ?? 0,
            v[4] ?? 0,
            (v[5] ?? 0) + dx,
            (v[6] ?? 0) + dy,
          ],
        };
      default:
        return { type: cmd.type, values: [] };
    }
  });
  return applyCasePattern(abs, caseFlags);
}

export function scalePath(
  commands: readonly PathCommand[],
  sx: number,
  sy: number = sx,
): PathCommand[] {
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx === 0 || sy === 0) {
    return commands.map((c) => ({ type: c.type, values: [...c.values] }));
  }
  const caseFlags = commands.map((c) => isRelativeCommand(c.type));
  const flipSweep = sx * sy < 0;
  const abs = toAbsolute(commands).map((cmd): PathCommand => {
    const v = cmd.values;
    switch (cmd.type) {
      case 'M':
      case 'L':
      case 'T':
        return { type: cmd.type, values: [(v[0] ?? 0) * sx, (v[1] ?? 0) * sy] };
      case 'H':
        return { type: 'H', values: [(v[0] ?? 0) * sx] };
      case 'V':
        return { type: 'V', values: [(v[0] ?? 0) * sy] };
      case 'C':
        return {
          type: 'C',
          values: [
            (v[0] ?? 0) * sx,
            (v[1] ?? 0) * sy,
            (v[2] ?? 0) * sx,
            (v[3] ?? 0) * sy,
            (v[4] ?? 0) * sx,
            (v[5] ?? 0) * sy,
          ],
        };
      case 'S':
      case 'Q':
        return {
          type: cmd.type,
          values: [(v[0] ?? 0) * sx, (v[1] ?? 0) * sy, (v[2] ?? 0) * sx, (v[3] ?? 0) * sy],
        };
      case 'A':
        return {
          type: 'A',
          values: [
            Math.abs((v[0] ?? 0) * sx),
            Math.abs((v[1] ?? 0) * sy),
            flipSweep ? -(v[2] ?? 0) : (v[2] ?? 0),
            v[3] ? 1 : 0,
            flipSweep ? (v[4] ? 0 : 1) : v[4] ? 1 : 0,
            (v[5] ?? 0) * sx,
            (v[6] ?? 0) * sy,
          ],
        };
      default:
        return { type: cmd.type, values: [] };
    }
  });
  return applyCasePattern(abs, caseFlags);
}

export function flipPath(commands: readonly PathCommand[], axis: 'x' | 'y'): PathCommand[] {
  if (commands.length === 0) return [];
  const { bounds } = analyzePath(commands);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const shifted = translatePath(commands, -centerX, -centerY);
  const mirrored = scalePath(shifted, axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1);
  return translatePath(mirrored, centerX, centerY);
}

export function normalizePathToOrigin(commands: readonly PathCommand[]): PathCommand[] {
  if (commands.length === 0) return [];
  const { bounds } = analyzePath(commands);
  return translatePath(commands, -bounds.minX, -bounds.minY);
}

export function moveCommandPoint(
  commands: readonly PathCommand[],
  commandIndex: number,
  role: DragRole,
  absX: number,
  absY: number,
  precision: number,
): PathCommand[] {
  const target = commands[commandIndex];
  if (!target) return commands.map((c) => ({ type: c.type, values: [...c.values] }));

  const analysis = analyzePath(commands);
  const seg = analysis.segments[commandIndex];
  if (!seg) return commands.map((c) => ({ type: c.type, values: [...c.values] }));

  const rel = isRelativeCommand(target.type);
  const start = seg.start;
  const nextX = roundNum(rel ? absX - start.x : absX, precision);
  const nextY = roundNum(rel ? absY - start.y : absY, precision);

  return commands.map((cmd, idx) => {
    if (idx !== commandIndex) return { type: cmd.type, values: [...cmd.values] };
    const values = [...cmd.values];
    const upper = cmd.type.toUpperCase();

    if (role === 'end') {
      switch (upper) {
        case 'M':
        case 'L':
        case 'T':
          values[0] = nextX;
          values[1] = nextY;
          break;
        case 'H':
          values[0] = nextX;
          break;
        case 'V':
          values[0] = nextY;
          break;
        case 'C':
          values[4] = nextX;
          values[5] = nextY;
          break;
        case 'S':
        case 'Q':
          values[2] = nextX;
          values[3] = nextY;
          break;
        case 'A':
          values[5] = nextX;
          values[6] = nextY;
          break;
      }
    } else if (role === 'cp1') {
      if (upper === 'C' || upper === 'Q') {
        values[0] = nextX;
        values[1] = nextY;
      }
    } else if (role === 'cp2') {
      if (upper === 'C') {
        values[2] = nextX;
        values[3] = nextY;
      } else if (upper === 'S') {
        values[0] = nextX;
        values[1] = nextY;
      }
    }

    return { type: cmd.type, values };
  });
}

export function appendSampleCommand(
  commands: readonly PathCommand[],
  kind: 'L' | 'C' | 'Q' | 'Z',
): PathCommand[] {
  const copy = commands.map((c) => ({ type: c.type, values: [...c.values] }));
  if (copy.length === 0) {
    copy.push({ type: 'M', values: [10, 50] });
  }
  const analysis = analyzePath(copy);
  const lastSeg = analysis.segments[analysis.segments.length - 1];
  const end = lastSeg?.end ?? { x: 10, y: 50 };
  const step = Math.max(
    12,
    Math.round(Math.max(analysis.bounds.width, analysis.bounds.height) * 0.25),
  );

  switch (kind) {
    case 'L':
      copy.push({ type: 'L', values: [roundNum(end.x + step, 1), roundNum(end.y, 1)] });
      break;
    case 'Q':
      copy.push({
        type: 'Q',
        values: [
          roundNum(end.x + step * 0.5, 1),
          roundNum(end.y - step * 0.6, 1),
          roundNum(end.x + step, 1),
          roundNum(end.y, 1),
        ],
      });
      break;
    case 'C':
      copy.push({
        type: 'C',
        values: [
          roundNum(end.x + step * 0.3, 1),
          roundNum(end.y - step * 0.6, 1),
          roundNum(end.x + step * 0.7, 1),
          roundNum(end.y + step * 0.6, 1),
          roundNum(end.x + step, 1),
          roundNum(end.y, 1),
        ],
      });
      break;
    case 'Z':
      copy.push({ type: 'Z', values: [] });
      break;
  }
  return copy;
}

export interface ViewBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
  gridStep: number;
}

export function computeCanvasViewBox(bounds: Bounds): ViewBoxRect {
  const span = Math.max(bounds.width, bounds.height, 10);
  const pad = span * 0.18;
  const width = Math.max(bounds.width + pad * 2, span * 0.6);
  const height = Math.max(bounds.height + pad * 2, span * 0.6);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;

  const rawStep = Math.max(width, height) / 8;
  const mag = 10 ** Math.floor(Math.log10(Math.max(rawStep, 1e-4)));
  const norm = rawStep / mag;
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;

  return {
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
    gridStep: nice * mag,
  };
}

export function buildSvgMarkup(
  d: string,
  bounds: Bounds,
  fillMode: 'tint' | 'solid' | 'stroke',
): string {
  const pad = Math.max(bounds.width, bounds.height, 10) * 0.08;
  const x = formatNum(bounds.minX - pad, 2, false);
  const y = formatNum(bounds.minY - pad, 2, false);
  const w = formatNum(Math.max(bounds.width + pad * 2, 1), 2, false);
  const h = formatNum(Math.max(bounds.height + pad * 2, 1), 2, false);
  const strokeW = formatNum(Math.max(bounds.width, bounds.height, 10) * 0.02, 2, false);

  const fillAttr =
    fillMode === 'solid'
      ? code`fill="#2563eb"`
      : fillMode === 'tint'
        ? code`fill="rgba(37, 99, 235, 0.16)"`
        : code`fill="none"`;
  const strokeAttr =
    fillMode === 'solid'
      ? code`stroke="none"`
      : code`stroke="#2563eb" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round"`;

  const escapedD = d.replace(/"/g, '&quot;');
  return code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">\n  <path d="${escapedD}" ${fillAttr} ${strokeAttr} />\n</svg>\n`;
}
