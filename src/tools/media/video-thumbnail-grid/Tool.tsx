'use client';

import { encodeCanvas, maxCanvasPixels, releaseCanvas } from '@/engines/image-canvas';
import { fitText, formatTimecode, openVideo } from '@/engines/video-frames';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { planSheet } from './logic';
import { fields } from './options';
import { s } from './strings';

async function describe(file: File): Promise<string | undefined> {
  try {
    const video = await openVideo(file, { timeoutMs: 15_000 });
    video.close();
    return s.describe(formatTimecode(video.duration), video.width, video.height);
  } catch {
    // Making the sheet says what is wrong, in full.
    return undefined;
  }
}

export default function VideoThumbnailGrid() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.opening);
        const video = await openVideo(file, { signal });
        let canvas: CanvasLike | null = null;
        try {
          const plan = planSheet(options, video, file, maxCanvasPixels());
          const { layout, metrics, colors } = plan;
          canvas = createCanvas(layout.width, layout.height);
          const context = context2d(canvas);
          context.fillStyle = colors.background;
          context.fillRect(0, 0, layout.width, layout.height);
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.textBaseline = 'top';
          if (plan.header && layout.header) {
            const { x, y, width } = layout.header;
            const measure = (text: string) => context.measureText(text).width;
            context.fillStyle = colors.ink;
            context.font = plan.fonts.title;
            context.fillText(fitText(plan.header.title, width, measure), x, y);
            context.fillStyle = colors.soft;
            context.font = plan.fonts.details;
            context.fillText(fitText(plan.header.details, width, measure), x, metrics.detailsY);
          }
          context.font = plan.fonts.label;
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          for (const [index, time] of plan.times.entries()) {
            const cell = layout.cells[index];
            if (!cell) break;
            progress(index / plan.times.length, s.frameOf(index + 1, plan.times.length));
            await video.seek(time, signal);
            video.draw(context, cell.x, cell.y, cell.width, cell.height);
            const label = plan.labels[index];
            if (label) {
              context.fillStyle = colors.soft;
              context.fillText(
                label,
                cell.x + cell.width / 2,
                cell.labelY + metrics.labelHeight / 2,
              );
            }
          }
          progress(null, s.saving);
          const blob = await encodeCanvas(canvas, { type: plan.type, quality: 90 });
          return { name: plan.fileName, blob };
        } finally {
          video.close();
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
