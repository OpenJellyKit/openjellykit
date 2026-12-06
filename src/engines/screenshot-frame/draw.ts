import { createCanvas, type CanvasLike } from '@/lib/files';
import { code } from '@/lib/strings';
import { lidRow, type Circle, type FramePlan, type Rect } from './layout';
import { fitText } from './text';

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type FrameTheme = 'light' | 'dark';

export type FrameLook = {
  /** Browser, mac and windows frames. Default light. */
  theme?: FrameTheme;
  /** Mac and windows title bar text. */
  title?: string;
  /** Browser address field text. */
  address?: string;
  /** Phone and laptop body colour, as any CSS colour. */
  bodyColor?: string;
  /** Fills the whole picture first; leave out for a transparent background. */
  background?: string | null;
};

/** Paints the screenshot into `rect` (layout units; the context is already scaled). */
export type PaintScreen = (context: Context2D, rect: Rect) => void;

export type DrawEnv = {
  /** Makes the off-screen canvas a tilted laptop lid is drawn on first. */
  createCanvas: (width: number, height: number) => CanvasLike;
};

const PALETTE = {
  light: {
    bar: '#eef0f3',
    edge: 'rgba(0, 0, 0, 0.14)',
    field: '#ffffff',
    text: '#3a3d42',
    soft: '#6b7079',
    dot: '#c8ccd2',
    screen: '#ffffff',
  },
  dark: {
    bar: '#2a2c31',
    edge: 'rgba(255, 255, 255, 0.12)',
    field: '#1c1d21',
    text: code`#e6e7ea`,
    soft: '#a3a7b0',
    dot: '#4a4d55',
    screen: '#16171a',
  },
} as const;

const TRAFFIC = ['#ff5f57', '#febc2e', '#28c840'] as const;
const FONT_STACK = code`system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;

type Corners = { tl: number; tr: number; br: number; bl: number };

/** A rounded rectangle path built from arcs, which every browser draws (unlike older roundRect). */
export function traceRoundRect(context: Context2D, rect: Rect, radius: number | Corners): void {
  const limit = Math.max(0, Math.min(rect.width, rect.height) / 2);
  const r =
    typeof radius === 'number' ? { tl: radius, tr: radius, br: radius, bl: radius } : radius;
  const tl = Math.min(limit, Math.max(0, r.tl));
  const tr = Math.min(limit, Math.max(0, r.tr));
  const br = Math.min(limit, Math.max(0, r.br));
  const bl = Math.min(limit, Math.max(0, r.bl));
  const { x, y, width, height } = rect;
  context.beginPath();
  context.moveTo(x + tl, y);
  context.lineTo(x + width - tr, y);
  context.arcTo(x + width, y, x + width, y + tr, tr);
  context.lineTo(x + width, y + height - br);
  context.arcTo(x + width, y + height, x + width - br, y + height, br);
  context.lineTo(x + bl, y + height);
  context.arcTo(x, y + height, x, y + height - bl, bl);
  context.lineTo(x, y + tl);
  context.arcTo(x, y, x + tl, y, tl);
  context.closePath();
}

function circle(context: Context2D, dot: Circle, fill: string) {
  context.beginPath();
  context.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
}

function withShadow(context: Context2D, plan: FramePlan, paint: () => void) {
  const { blur, offsetY, alpha } = plan.layout.shadow;
  context.save();
  if (blur > 0) {
    // Shadow sizes ignore the context's transform, so they are scaled here.
    context.shadowColor = code`rgba(0, 0, 0, ${alpha.toFixed(3)})`;
    context.shadowBlur = blur * plan.scale;
    context.shadowOffsetY = offsetY * plan.scale;
  }
  paint();
  context.restore();
}

function text(
  context: Context2D,
  value: string,
  box: Rect,
  size: number,
  color: string,
  align: 'left' | 'center',
) {
  context.font = code`500 ${size}px ${FONT_STACK}`;
  const fitted = fitText(value, box.width, (part) => context.measureText(part).width);
  if (!fitted) return;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.textAlign = align;
  context.fillText(
    fitted,
    align === 'center' ? box.x + box.width / 2 : box.x,
    box.y + box.height / 2,
  );
}

function strokeGlyph(context: Context2D, color: string, width: number, path: () => void) {
  context.beginPath();
  path();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke();
}

function drawWindow(context: Context2D, plan: FramePlan, look: FrameLook, paint: PaintScreen) {
  const { layout } = plan;
  const parts = layout.window;
  if (!parts) return;
  const colors = PALETTE[look.theme ?? 'light'];
  const { body, radius, screen, unit } = layout;

  withShadow(context, plan, () => {
    traceRoundRect(context, body, radius);
    context.fillStyle = colors.bar;
    context.fill();
  });

  context.save();
  traceRoundRect(context, body, radius);
  context.clip();
  context.fillStyle = colors.screen;
  context.fillRect(screen.x, screen.y, screen.width, screen.height);
  paint(context, screen);
  context.fillStyle = colors.edge;
  context.fillRect(body.x, screen.y - unit, body.width, unit);
  context.restore();

  const dotColors = layout.kind === 'mac' ? TRAFFIC : [colors.dot, colors.dot, colors.dot];
  parts.dots.forEach((dot, index) => circle(context, dot, dotColors[index] ?? colors.dot));

  const line = 1.6 * unit;
  const [back, forward, reload] = parts.nav;
  if (back && forward && reload) {
    const g = back.r * 0.55;
    strokeGlyph(context, colors.soft, line, () => {
      context.moveTo(back.x + g * 0.5, back.y - g);
      context.lineTo(back.x - g * 0.5, back.y);
      context.lineTo(back.x + g * 0.5, back.y + g);
    });
    strokeGlyph(context, colors.soft, line, () => {
      context.moveTo(forward.x - g * 0.5, forward.y - g);
      context.lineTo(forward.x + g * 0.5, forward.y);
      context.lineTo(forward.x - g * 0.5, forward.y + g);
    });
    strokeGlyph(context, colors.soft, line, () => {
      context.arc(reload.x, reload.y, g, -Math.PI * 0.35, Math.PI * 1.45);
    });
    const tip = {
      x: reload.x + g * Math.cos(-Math.PI * 0.35),
      y: reload.y + g * Math.sin(-Math.PI * 0.35),
    };
    strokeGlyph(context, colors.soft, line, () => {
      context.moveTo(tip.x - g * 0.55, tip.y - g * 0.15);
      context.lineTo(tip.x, tip.y);
      context.lineTo(tip.x + g * 0.05, tip.y - g * 0.6);
    });
  }

  if (parts.address) {
    const field = parts.address;
    traceRoundRect(context, field, field.height / 2);
    context.fillStyle = colors.field;
    context.fill();
    context.strokeStyle = colors.edge;
    context.lineWidth = unit;
    context.stroke();
    const inset = field.height * 0.55;
    text(
      context,
      look.address ?? '',
      { ...field, x: field.x + inset, width: field.width - 2 * inset },
      parts.fontSize,
      colors.text,
      'left',
    );
  }

  if (parts.title) {
    text(
      context,
      look.title ?? '',
      parts.title,
      parts.fontSize,
      colors.text,
      layout.kind === 'mac' ? 'center' : 'left',
    );
  }

  const [minimise, maximise, close] = parts.captions;
  if (minimise && maximise && close) {
    const g = 5 * unit;
    const thin = unit;
    strokeGlyph(context, colors.text, thin, () => {
      const c = { x: minimise.x + minimise.width / 2, y: minimise.y + minimise.height / 2 };
      context.moveTo(c.x - g, c.y);
      context.lineTo(c.x + g, c.y);
    });
    strokeGlyph(context, colors.text, thin, () => {
      const c = { x: maximise.x + maximise.width / 2, y: maximise.y + maximise.height / 2 };
      context.rect(c.x - g, c.y - g, g * 2, g * 2);
    });
    strokeGlyph(context, colors.text, thin, () => {
      const c = { x: close.x + close.width / 2, y: close.y + close.height / 2 };
      context.moveTo(c.x - g, c.y - g);
      context.lineTo(c.x + g, c.y + g);
      context.moveTo(c.x + g, c.y - g);
      context.lineTo(c.x - g, c.y + g);
    });
  }

  traceRoundRect(context, body, radius);
  context.strokeStyle = colors.edge;
  context.lineWidth = unit;
  context.stroke();
}

function drawPhone(context: Context2D, plan: FramePlan, look: FrameLook, paint: PaintScreen) {
  const { layout } = plan;
  const parts = layout.phone;
  if (!parts) return;
  const bodyColor = look.bodyColor ?? '#1f2328';

  for (const button of parts.buttons) {
    traceRoundRect(context, button, Math.min(button.width, button.height) / 2);
    context.fillStyle = bodyColor;
    context.fill();
    context.fillStyle = 'rgba(0, 0, 0, 0.25)';
    context.fill();
  }

  withShadow(context, plan, () => {
    traceRoundRect(context, layout.body, layout.radius);
    context.fillStyle = bodyColor;
    context.fill();
  });
  // A faint rim so a body the same colour as the background still reads as an object.
  traceRoundRect(context, layout.body, layout.radius);
  context.strokeStyle = 'rgba(127, 127, 127, 0.35)';
  context.lineWidth = Math.max(1, layout.body.width * 0.003);
  context.stroke();

  context.save();
  traceRoundRect(context, layout.screen, layout.screenRadius);
  context.clip();
  context.fillStyle = '#000000';
  context.fillRect(layout.screen.x, layout.screen.y, layout.screen.width, layout.screen.height);
  paint(context, layout.screen);
  context.restore();

  circle(context, parts.camera, '#0b0c0e');
  circle(context, { ...parts.camera, r: parts.camera.r * 0.45 }, '#1d2230');
}

function drawLid(
  context: Context2D,
  plan: FramePlan,
  look: FrameLook,
  paint: PaintScreen,
  origin: { x: number; y: number },
) {
  const parts = plan.layout.laptop;
  if (!parts) return;
  const bodyColor = look.bodyColor ?? '#1f2328';
  const r = parts.lidRadius;
  const lidRect = { x: origin.x, y: origin.y, width: parts.lid.width, height: parts.lid.height };
  traceRoundRect(context, lidRect, { tl: r, tr: r, br: r * 0.2, bl: r * 0.2 });
  context.fillStyle = bodyColor;
  context.fill();
  const screen = {
    ...parts.lidScreen,
    x: origin.x + parts.lidScreen.x,
    y: origin.y + parts.lidScreen.y,
  };
  context.save();
  context.beginPath();
  context.rect(screen.x, screen.y, screen.width, screen.height);
  context.clip();
  context.fillStyle = '#000000';
  context.fillRect(screen.x, screen.y, screen.width, screen.height);
  paint(context, screen);
  context.restore();
  circle(
    context,
    { x: origin.x + parts.camera.x, y: origin.y + parts.camera.y, r: parts.camera.r },
    '#0b0c0e',
  );
}

function drawLaptop(
  context: Context2D,
  plan: FramePlan,
  look: FrameLook,
  paint: PaintScreen,
  env: DrawEnv,
) {
  const parts = plan.layout.laptop;
  if (!parts) return;
  const bodyColor = look.bodyColor ?? '#1f2328';
  const { lid, lidX, lidY, lidHeight, topScale, base, notch } = parts;
  const tilted = topScale < 1;
  const topInset = (lid.width * (1 - topScale)) / 2;

  withShadow(context, plan, () => {
    if (tilted) {
      context.beginPath();
      context.moveTo(lidX + topInset, lidY);
      context.lineTo(lidX + lid.width - topInset, lidY);
      context.lineTo(lidX + lid.width, lidY + lidHeight);
      context.lineTo(lidX, lidY + lidHeight);
      context.closePath();
    } else {
      const r = parts.lidRadius;
      traceRoundRect(
        context,
        { x: lidX, y: lidY, width: lid.width, height: lid.height },
        {
          tl: r,
          tr: r,
          br: r * 0.2,
          bl: r * 0.2,
        },
      );
    }
    context.fillStyle = bodyColor;
    context.fill();
    traceRoundRect(context, base, { tl: 0, tr: 0, br: base.height * 0.6, bl: base.height * 0.6 });
    context.fill();
  });
  // The front lip is a shade darker than the deck, which gives the base its depth.
  context.save();
  traceRoundRect(context, base, { tl: 0, tr: 0, br: base.height * 0.6, bl: base.height * 0.6 });
  context.clip();
  context.fillStyle = 'rgba(255, 255, 255, 0.12)';
  context.fillRect(base.x, base.y, base.width, base.height * 0.45);
  context.fillStyle = 'rgba(0, 0, 0, 0.22)';
  context.fillRect(base.x, base.y + base.height * 0.45, base.width, base.height * 0.55);
  traceRoundRect(context, notch, { tl: 0, tr: 0, br: notch.height, bl: notch.height });
  context.fillStyle = 'rgba(0, 0, 0, 0.25)';
  context.fill();
  context.restore();

  if (!tilted) {
    drawLid(context, plan, look, paint, { x: lidX, y: lidY });
    return;
  }

  // A tilted lid is drawn flat off screen, then copied row by row at its perspective width.
  const scale = plan.scale;
  const flatW = Math.max(1, Math.round(lid.width * scale));
  const flatH = Math.max(1, Math.round(lid.height * scale));
  const flat = env.createCanvas(flatW, flatH);
  try {
    const flatContext = flat.getContext('2d') as Context2D | null;
    if (!flatContext) return;
    flatContext.setTransform(scale, 0, 0, scale, 0, 0);
    drawLid(flatContext, plan, look, paint, { x: 0, y: 0 });
    const rows = Math.max(1, Math.round(lidHeight * scale));
    const step = lidHeight / rows;
    const centre = lidX + lid.width / 2;
    for (let row = 0; row < rows; row += 1) {
      const a = lidRow(row * step, lid.height, parts.tilt, parts.distance);
      const b = lidRow((row + 1) * step, lid.height, parts.tilt, parts.distance);
      const sourceY = a.sourceY * scale;
      const sourceH = Math.max(1 / scale, b.sourceY - a.sourceY) * scale;
      const width = lid.width * a.scale;
      context.drawImage(
        flat,
        0,
        Math.min(flatH - sourceH, sourceY),
        flatW,
        Math.min(flatH, sourceH),
        centre - width / 2,
        lidY + row * step,
        width,
        step + 0.5 / scale,
      );
    }
  } finally {
    flat.width = 1;
    flat.height = 1;
  }
}

/**
 * Draws the whole framed picture onto `context`, which must be `plan.width` × `plan.height` and
 * cleared. `paint` draws the screenshot (or anything else) into the screen rectangle; it is
 * called once, already clipped to the screen's shape.
 */
export function drawFrame(
  context: Context2D,
  plan: FramePlan,
  look: FrameLook,
  paint: PaintScreen,
  env: DrawEnv = { createCanvas },
): void {
  context.save();
  context.setTransform(plan.scale, 0, 0, plan.scale, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  if (look.background) {
    context.fillStyle = look.background;
    context.fillRect(0, 0, plan.layout.width, plan.layout.height);
  }
  if (plan.layout.kind === 'phone') drawPhone(context, plan, look, paint);
  else if (plan.layout.kind === 'laptop') drawLaptop(context, plan, look, paint, env);
  else drawWindow(context, plan, look, paint);
  context.restore();
}

/**
 * A neutral stand-in page (a header, a headline block and three cards, no words) for previews
 * before a screenshot is chosen.
 */
export function paintSampleScreen(theme: FrameTheme): PaintScreen {
  const dark = theme === 'dark';
  const colors = {
    page: dark ? '#15171c' : '#f7f8fa',
    header: dark ? '#1f232b' : '#ffffff',
    block: dark ? '#2c3340' : '#e3e7ee',
    accent: dark ? '#4f7cff' : '#2f6bff',
    card: dark ? '#1f232b' : '#ffffff',
  };
  return (context, rect) => {
    const { x, y, width, height } = rect;
    const u = Math.min(width, height) / 100;
    context.fillStyle = colors.page;
    context.fillRect(x, y, width, height);
    const header = Math.max(8 * u, height * 0.08);
    context.fillStyle = colors.header;
    context.fillRect(x, y, width, header);
    context.fillStyle = colors.accent;
    context.fillRect(x + 6 * u, y + header * 0.3, header * 0.4, header * 0.4);
    context.fillStyle = colors.block;
    context.fillRect(x + width - 6 * u - width * 0.3, y + header * 0.4, width * 0.3, header * 0.2);
    const side = 6 * u;
    const heroY = y + header + 6 * u;
    context.fillRect(x + side, heroY, width * 0.55, 5 * u);
    context.fillRect(x + side, heroY + 8 * u, width * 0.4, 3 * u);
    context.fillStyle = colors.accent;
    traceRoundRect(
      context,
      { x: x + side, y: heroY + 15 * u, width: 18 * u, height: 6 * u },
      1.5 * u,
    );
    context.fill();
    const portrait = height > width;
    const count = portrait ? 1 : 3;
    const gap = 4 * u;
    const cardsY = heroY + 27 * u;
    const cardW = (width - 2 * side - (count - 1) * gap) / count;
    const cardH = portrait
      ? Math.max(0, (y + height - cardsY - 3 * gap) / 3)
      : Math.max(0, Math.min(40 * u, y + height - cardsY - side));
    const rows = portrait ? 3 : 1;
    for (let row = 0; row < rows; row += 1) {
      for (let index = 0; index < count; index += 1) {
        const card = {
          x: x + side + index * (cardW + gap),
          y: cardsY + row * (cardH + gap),
          width: cardW,
          height: cardH,
        };
        if (card.height <= 0) continue;
        traceRoundRect(context, card, 2 * u);
        context.fillStyle = colors.card;
        context.fill();
        context.fillStyle = colors.block;
        context.fillRect(card.x + 3 * u, card.y + 3 * u, card.width * 0.5, 2.5 * u);
        context.fillRect(card.x + 3 * u, card.y + 7 * u, card.width * 0.75, 1.8 * u);
      }
    }
  };
}
