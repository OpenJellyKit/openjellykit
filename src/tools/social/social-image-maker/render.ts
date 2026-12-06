import { drawSmooth } from '@/lib/files';
import { code } from '@/lib/strings';
import {
  coverRect,
  fontFor,
  gradientLine,
  layoutDesign,
  type FontFamily,
  type Layout,
  type Measure,
  type SizePreset,
  type TextBlock,
} from './logic';
import type { Options } from './options';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type Assets = { photo: ImageBitmap | null; logo: ImageBitmap | null };

function measurer(context: Context, family: FontFamily): Measure {
  return (text, px, weight) => {
    context.font = fontFor(family, px, weight);
    return context.measureText(text).width;
  };
}

function paintBackground(
  context: Context,
  values: Options,
  size: SizePreset,
  photo: ImageBitmap | null,
) {
  const { width, height } = size;
  if (photo) {
    const rect = coverRect(photo, size);
    // Halves a large photo first, so it is not aliased in Firefox.
    drawSmooth(context, photo, rect.x, rect.y, rect.width, rect.height);
    if (values.darken > 0) {
      context.fillStyle = code`rgba(0, 0, 0, ${values.darken / 100})`;
      context.fillRect(0, 0, width, height);
    }
    return;
  }
  if (values.background === 'gradient') {
    const line = gradientLine(size, values.angle);
    const gradient = context.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
    gradient.addColorStop(0, values.color1);
    gradient.addColorStop(1, values.color2);
    context.fillStyle = gradient;
  } else {
    context.fillStyle = values.color1;
  }
  context.fillRect(0, 0, width, height);
}

function paintBlock(context: Context, block: TextBlock, family: FontFamily, bold: boolean) {
  context.font = fontFor(family, block.px, bold ? 'bold' : 'normal');
  for (const line of block.lines) context.fillText(line.text, line.x, line.y);
}

/** Paints the whole design at the preset's size and returns where things went. */
export function paintDesign(
  context: Context,
  values: Options,
  size: SizePreset,
  assets: Assets,
): Layout {
  paintBackground(context, values, size, assets.photo);
  const layout = layoutDesign(
    size,
    {
      headline: values.headline,
      subtitle: values.subtitle,
      smallPrint: values.smallPrint,
      textSize: values.textSize,
      align: values.align,
      valign: values.valign,
      logoAspect: assets.logo ? assets.logo.width / assets.logo.height : null,
      logoCorner: values.logoCorner,
      logoSize: values.logoSize,
    },
    measurer(context, values.font),
  );

  if (assets.logo && layout.logo) {
    context.imageSmoothingQuality = 'high';
    const { x, y, width, height } = layout.logo;
    context.drawImage(assets.logo, x, y, width, height);
  }

  context.save();
  context.fillStyle = values.textColor;
  context.textAlign = values.align;
  context.textBaseline = 'middle';
  if (values.textShadow) {
    context.shadowColor = code`rgba(0, 0, 0, 0.55)`;
    context.shadowBlur = Math.max(2, layout.headline.px * 0.18);
    context.shadowOffsetY = Math.max(1, layout.headline.px * 0.04);
  }
  paintBlock(context, layout.headline, values.font, true);
  paintBlock(context, layout.subtitle, values.font, false);
  const small = layout.smallPrint.lines[0];
  if (small) {
    context.globalAlpha = 0.85;
    context.textAlign = layout.smallPrintAlign;
    paintBlock(context, layout.smallPrint, values.font, false);
  }
  context.restore();
  return layout;
}

const GUIDE_FILL_COVERED = code`rgba(200, 30, 30, 0.45)`;
const GUIDE_FILL_AVATAR = code`rgba(0, 0, 0, 0.45)`;
const GUIDE_LINE = code`#ffffff`;
const GUIDE_SHADOW = code`#000000`;

/** Copies the finished design and marks the platform's zones on top. */
export function paintGuides(
  target: HTMLCanvasElement,
  design: CanvasImageSource,
  size: SizePreset,
) {
  const context = target.getContext('2d');
  if (!context) return;
  const k = target.width / size.width;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, target.width, target.height);
  context.drawImage(design, 0, 0, target.width, target.height);
  context.lineWidth = 2;
  context.font = fontFor('sans', 13, 'bold');
  context.textBaseline = 'top';
  context.textAlign = 'left';

  const label = (text: string, x: number, y: number) => {
    context.lineWidth = 3;
    context.strokeStyle = GUIDE_SHADOW;
    context.strokeText(text, x, y);
    context.fillStyle = GUIDE_LINE;
    context.fillText(text, x, y);
  };

  size.guides.forEach((guide, index) => {
    if (guide.shape === 'circle') {
      context.beginPath();
      context.arc(guide.cx * k, guide.cy * k, guide.r * k, 0, Math.PI * 2);
      context.fillStyle = GUIDE_FILL_AVATAR;
      context.fill();
      context.setLineDash([]);
      context.lineWidth = 2;
      context.strokeStyle = GUIDE_LINE;
      context.stroke();
      label(
        guide.label,
        Math.max(4, (guide.cx - guide.r) * k),
        Math.max(4, (guide.cy - guide.r) * k - 18),
      );
      return;
    }
    const x = guide.rect.x * k;
    const y = guide.rect.y * k;
    const w = guide.rect.width * k;
    const h = guide.rect.height * k;
    if (guide.tone === 'covered') {
      context.fillStyle = GUIDE_FILL_COVERED;
      context.fillRect(x, y, w, h);
    }
    context.setLineDash(guide.tone === 'keep' ? [8, 6] : []);
    context.lineWidth = 2;
    context.strokeStyle = GUIDE_SHADOW;
    context.strokeRect(x + 1, y + 1, w - 2, h - 2);
    context.strokeStyle = GUIDE_LINE;
    context.strokeRect(x + 2, y + 2, w - 4, h - 4);
    context.setLineDash([]);
    // Nested bands share a top edge, so stagger their labels.
    label(guide.label, x + 6, y + 6 + index * 18);
  });
}
