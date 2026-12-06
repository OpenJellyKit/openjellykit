'use client';

import { useState } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { coverRect, fileNameFor, layoutCard, SIZES, weakestContrast, type Layout } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function paintBackground(
  context: Context,
  values: Options,
  width: number,
  height: number,
  photo: ImageBitmap | null,
) {
  if (photo) {
    const rect = coverRect(photo, { width, height });
    context.imageSmoothingQuality = 'high';
    context.drawImage(photo, rect.x, rect.y, rect.width, rect.height);
    if (values.darken > 0) {
      context.fillStyle = code`rgba(0, 0, 0, ${values.darken / 100})`;
      context.fillRect(0, 0, width, height);
    }
    return;
  }
  if (values.background === 'gradient') {
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, values.color1);
    gradient.addColorStop(1, values.color2);
    context.fillStyle = gradient;
  } else {
    context.fillStyle = values.color1;
  }
  context.fillRect(0, 0, width, height);
}

function paintLayout(context: Context, values: Options, layout: Layout) {
  context.textBaseline = 'top';
  context.textAlign = layout.style.align;
  if (layout.mark) {
    context.fillStyle = values.accentColor;
    context.font = layout.mark.font;
    context.fillText(s.openQuote, layout.mark.x, layout.mark.y - layout.mark.px * 0.12);
  }
  if (layout.bar) {
    context.fillStyle = values.accentColor;
    context.fillRect(layout.bar.x, layout.bar.y, layout.bar.width, layout.bar.height);
  }
  context.fillStyle = values.textColor;
  context.font = layout.quoteFont;
  for (const line of layout.lines) context.fillText(line.text, line.x, line.y);
  context.fillStyle = values.accentColor;
  context.font = layout.bylineFont;
  for (const line of layout.byline) context.fillText(line.text, line.x, line.y);
}

export default function QuoteCardMaker() {
  const [overflow, setOverflow] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);

  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseBackground, required: false }}
      canvas={{
        size: (values) => SIZES[values.size],
        filename: (values) => fileNameFor(values.size),
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.alt(values.quote.trim(), values.author.trim()),
        draw: (context, values, { width, height, source }) => {
          if (!values.quote.trim()) throw new ToolError(s.emptyQuote);
          paintBackground(context, values, width, height, source);
          const layout = layoutCard({ width, height }, values, (text, font) => {
            context.font = font;
            return context.measureText(text).width;
          });
          paintLayout(context, values, layout);
          setOverflow(layout.overflow);
          setHasPhoto(source !== null);
        },
      }}
      footer={(values) => {
        const backgrounds =
          values.background === 'gradient' ? [values.color1, values.color2] : [values.color1];
        const contrast = hasPhoto ? 21 : weakestContrast(values.textColor, backgrounds);
        return (
          <>
            {overflow ? (
              <Notice tone="warn" role="status">
                {s.tooLong}
              </Notice>
            ) : null}
            {contrast < 4.5 ? (
              <Notice tone="warn" role="status">
                {s.lowContrast(contrast.toFixed(1))}
              </Notice>
            ) : null}
          </>
        );
      }}
    />
  );
}
