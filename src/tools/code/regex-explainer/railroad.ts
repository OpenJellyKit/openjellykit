/**
 * Lays out a railroad diagram as plain geometry (rectangles, text and paths) so the component only
 * has to draw it. Every element is measured first (its width, and how far it reaches above and
 * below the line it sits on), then drawn at a position.
 */

export type BoxTone = 'literal' | 'set' | 'assert' | 'ref';

export type DiagramNode =
  | { kind: 'box'; label: string; tone: BoxTone }
  | { kind: 'seq'; items: DiagramNode[] }
  | { kind: 'choice'; branches: DiagramNode[] }
  | {
      kind: 'repeat';
      item: DiagramNode;
      min: number;
      max: number | null;
      /** Shown under the loop; empty for none. */
      label: string;
    }
  | { kind: 'frame'; item: DiagramNode; label: string; tone: 'group' | 'look' };

export type Shape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; tone: BoxTone | 'group' | 'look' }
  | { kind: 'text'; x: number; y: number; text: string; role: 'box' | 'label' }
  | { kind: 'path'; d: string };

export type Diagram = { width: number; height: number; shapes: Shape[] };

const BOX_H = 26;
const HALF = BOX_H / 2;
const BOX_PAD = 10;
const GAP = 14;
const R = 8;
const V_GAP = 10;
const LABEL_H = 16;
const FRAME_PAD = 8;
const MARGIN = 14;
const END = 14;
/** Width of one character at the diagram's monospace size (12 px). */
const MONO_W = 7.3;
/** Width of one character of a label at its size (11 px, sans serif): generous on purpose. */
const LABEL_W = 6.4;

type Measured = {
  w: number;
  up: number;
  down: number;
  draw: (x: number, y: number, out: Shape[]) => void;
};

/** Display columns of a string: wide East Asian characters and emoji take two. */
export function columns(text: string): number {
  let total = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    total += code >= 0x2e80 ? 2 : 1;
  }
  return total;
}

function n(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function line(x1: number, y: number, x2: number, out: Shape[]): void {
  if (x2 > x1) out.push({ kind: 'path', d: `M${n(x1)} ${n(y)}H${n(x2)}` });
}

function measure(node: DiagramNode): Measured {
  switch (node.kind) {
    case 'box': {
      const w = Math.ceil(columns(node.label) * MONO_W) + BOX_PAD * 2;
      return {
        w,
        up: HALF,
        down: HALF,
        draw(x, y, out) {
          out.push({ kind: 'rect', x, y: y - HALF, w, h: BOX_H, tone: node.tone });
          out.push({ kind: 'text', x: x + w / 2, y: y + 4, text: node.label, role: 'box' });
        },
      };
    }
    case 'seq': {
      if (node.items.length === 0) {
        return { w: GAP * 2, up: 0, down: 0, draw: (x, y, out) => line(x, y, x + GAP * 2, out) };
      }
      const parts = node.items.map(measure);
      const w = parts.reduce((sum, part) => sum + part.w, 0) + GAP * (parts.length - 1);
      return {
        w,
        up: Math.max(...parts.map((part) => part.up)),
        down: Math.max(...parts.map((part) => part.down)),
        draw(x, y, out) {
          let at = x;
          parts.forEach((part, index) => {
            if (index > 0) {
              line(at, y, at + GAP, out);
              at += GAP;
            }
            part.draw(at, y, out);
            at += part.w;
          });
        },
      };
    }
    case 'choice': {
      const parts = node.branches.map(measure);
      const inner = Math.max(...parts.map((part) => part.w));
      const offsets: number[] = [];
      let previous = 0;
      parts.forEach((part, index) => {
        if (index === 0) {
          offsets.push(0);
          return;
        }
        const above = parts[index - 1];
        const next = Math.max(
          previous + (above?.down ?? 0) + V_GAP + part.up,
          previous + R * 2 + V_GAP,
        );
        offsets.push(next);
        previous = next;
      });
      const last = parts.length - 1;
      return {
        w: inner + R * 4,
        up: parts[0]?.up ?? 0,
        down: (offsets[last] ?? 0) + (parts[last]?.down ?? 0),
        draw(x, y, out) {
          const left = x + R * 2;
          const right = left + inner;
          const end = right + R * 2;
          parts.forEach((part, index) => {
            const by = y + (offsets[index] ?? 0);
            if (index === 0) {
              line(x, y, left, out);
              part.draw(left, y, out);
              line(left + part.w, y, end, out);
              return;
            }
            out.push({
              kind: 'path',
              d: `M${n(x)} ${n(y)}Q${n(x + R)} ${n(y)} ${n(x + R)} ${n(y + R)}V${n(by - R)}Q${n(x + R)} ${n(by)} ${n(left)} ${n(by)}`,
            });
            part.draw(left, by, out);
            out.push({
              kind: 'path',
              d: `M${n(left + part.w)} ${n(by)}H${n(right)}Q${n(end - R)} ${n(by)} ${n(end - R)} ${n(by - R)}V${n(y + R)}Q${n(end - R)} ${n(y)} ${n(end)} ${n(y)}`,
            });
          });
        },
      };
    }
    case 'repeat': {
      const part = measure(node.item);
      const loops = node.max === null || node.max > 1;
      const optional = node.min === 0;
      const labelWidth = node.label ? Math.ceil(node.label.length * LABEL_W) : 0;
      const w = Math.max(part.w + R * 4, labelWidth + R * 2);
      const skipRise = Math.max(part.up + V_GAP, R * 2);
      const loopDrop = Math.max(part.down + V_GAP, R * 2);
      return {
        w,
        up: optional ? skipRise : part.up,
        down: (loops ? loopDrop : part.down) + (node.label ? LABEL_H : 0),
        draw(x, y, out) {
          const start = x + (w - part.w) / 2;
          const end = start + part.w;
          line(x, y, start, out);
          part.draw(start, y, out);
          line(end, y, x + w, out);
          if (optional) {
            const top = y - skipRise;
            out.push({
              kind: 'path',
              d: `M${n(start - R * 2)} ${n(y)}Q${n(start - R)} ${n(y)} ${n(start - R)} ${n(y - R)}V${n(top + R)}Q${n(start - R)} ${n(top)} ${n(start)} ${n(top)}H${n(end)}Q${n(end + R)} ${n(top)} ${n(end + R)} ${n(top + R)}V${n(y - R)}Q${n(end + R)} ${n(y)} ${n(end + R * 2)} ${n(y)}`,
            });
          }
          if (loops) {
            const bottom = y + loopDrop;
            out.push({
              kind: 'path',
              d: `M${n(end)} ${n(y)}Q${n(end + R)} ${n(y)} ${n(end + R)} ${n(y + R)}V${n(bottom - R)}Q${n(end + R)} ${n(bottom)} ${n(end)} ${n(bottom)}H${n(start)}Q${n(start - R)} ${n(bottom)} ${n(start - R)} ${n(bottom - R)}V${n(y + R)}Q${n(start - R)} ${n(y)} ${n(start)} ${n(y)}`,
            });
          }
          if (node.label) {
            const below = y + (loops ? loopDrop : part.down) + LABEL_H - 4;
            out.push({ kind: 'text', x: x + w / 2, y: below, text: node.label, role: 'label' });
          }
        },
      };
    }
    case 'frame': {
      const part = measure(node.item);
      const labelWidth = Math.ceil(node.label.length * LABEL_W) + FRAME_PAD * 2;
      const w = Math.max(part.w + FRAME_PAD * 2, labelWidth);
      return {
        w,
        up: part.up + FRAME_PAD + LABEL_H,
        down: part.down + FRAME_PAD,
        draw(x, y, out) {
          const top = y - part.up - FRAME_PAD;
          out.push({
            kind: 'rect',
            x,
            y: top,
            w,
            h: part.up + part.down + FRAME_PAD * 2,
            tone: node.tone,
          });
          out.push({ kind: 'text', x: x + 4, y: top - 5, text: node.label, role: 'label' });
          const start = x + (w - part.w) / 2;
          line(x, y, start, out);
          part.draw(start, y, out);
          line(start + part.w, y, x + w, out);
        },
      };
    }
  }
}

/** The whole diagram, with a stop at each end and a margin around it. */
export function layoutDiagram(root: DiagramNode): Diagram {
  const body = measure(root);
  const shapes: Shape[] = [];
  const y = MARGIN + body.up;
  const x0 = MARGIN;
  const bodyX = x0 + END;
  shapes.push({
    kind: 'path',
    d: `M${n(x0)} ${n(y - 8)}V${n(y + 8)}M${n(x0)} ${n(y)}H${n(bodyX)}`,
  });
  body.draw(bodyX, y, shapes);
  const x1 = bodyX + body.w + END;
  shapes.push({
    kind: 'path',
    d: `M${n(bodyX + body.w)} ${n(y)}H${n(x1)}M${n(x1)} ${n(y - 8)}V${n(y + 8)}`,
  });
  return {
    width: Math.ceil(x1 + MARGIN),
    height: Math.ceil(y + body.down + MARGIN),
    shapes,
  };
}

/** How many nodes the diagram has, and how deeply they nest. */
export function diagramSize(root: DiagramNode): { nodes: number; depth: number } {
  let nodes = 0;
  let depth = 0;
  const stack: { node: DiagramNode; level: number }[] = [{ node: root, level: 1 }];
  while (stack.length > 0) {
    const next = stack.pop();
    if (!next) break;
    nodes += 1;
    depth = Math.max(depth, next.level);
    const { node, level } = next;
    if (node.kind === 'seq') for (const item of node.items) stack.push({ node: item, level });
    else if (node.kind === 'choice')
      for (const branch of node.branches) stack.push({ node: branch, level: level + 1 });
    else if (node.kind === 'repeat' || node.kind === 'frame')
      stack.push({ node: node.item, level: level + 1 });
  }
  return { nodes, depth };
}
