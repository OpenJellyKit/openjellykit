'use client';

import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
import type { PDFDocumentProxy, PDFPageProxy } from '@/lib/vendor/pdfjs';
import { Notice } from '@/ui';
import { previewScale, type PageResult, type Table } from './logic';
import { s } from './strings';

/**
 * The page as pdf.js draws it, with each table outlined and numbered and its
 * column guides drawn as numbered dashed lines, so the guides listed under a
 * table can be matched to the page. It shows; it is not edited by dragging.
 */
export function PagePreview({
  doc,
  page,
  tables,
}: {
  doc: PDFDocumentProxy;
  page: PageResult;
  tables: readonly Table[];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The page whose picture could not be drawn, if any.
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const failed = failedPage === page.number;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      let pdfPage: PDFPageProxy | null = null;
      try {
        pdfPage = await doc.getPage(page.number);
        const canvas = canvasRef.current;
        if (signal.aborted || !canvas) return;
        const viewport = pdfPage.getViewport({ scale: previewScale(page.width, page.height) });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        // Paper is white whatever the theme; a PDF page has no background of its own.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = pdfPage.render({ canvas, canvasContext: context, viewport });
        const stop = () => task.cancel();
        signal.addEventListener('abort', stop, { once: true });
        try {
          await task.promise;
        } finally {
          signal.removeEventListener('abort', stop);
        }
      } catch (caught) {
        const name = caught instanceof Error ? caught.name : '';
        if (!signal.aborted && !isAbortError(caught) && name !== 'RenderingCancelledException') {
          setFailedPage(page.number);
        }
      } finally {
        pdfPage?.cleanup();
      }
    })();
    return () => {
      controller.abort();
    };
  }, [doc, page.number, page.width, page.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => releaseCanvas(canvas);
  }, []);

  const guides = tables.reduce((sum, table) => sum + table.grid.columns.length, 0);
  const label = Math.min(page.width, page.height) / 45;
  return (
    <div className="flex flex-col gap-2">
      {failed ? <Notice tone="warn">{s.previewFailed}</Notice> : null}
      <div
        role="img"
        aria-label={s.previewAlt(page.number, tables.length, guides)}
        className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-md border border-line"
        style={{ aspectRatio: `${page.width} / ${page.height}` }}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full bg-surface" />
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full text-accent"
          viewBox={`0 0 ${page.width} ${page.height}`}
          preserveAspectRatio="none"
        >
          {tables.map((table, index) => {
            const { grid } = table;
            return (
              <g key={index} fill="none" stroke="currentColor">
                <rect
                  x={grid.left}
                  y={grid.top}
                  width={grid.right - grid.left}
                  height={grid.bottom - grid.top}
                  strokeWidth={label / 6}
                />
                {grid.rows.map((y) => (
                  <line
                    key={`r${y}`}
                    x1={grid.left}
                    x2={grid.right}
                    y1={y}
                    y2={y}
                    strokeWidth={label / 14}
                    strokeOpacity={0.6}
                  />
                ))}
                {grid.columns.map((x, column) => (
                  <g key={`c${x}`}>
                    <line
                      x1={x}
                      x2={x}
                      y1={grid.top}
                      y2={grid.bottom}
                      strokeWidth={label / 8}
                      strokeDasharray={`${label / 2} ${label / 3}`}
                    />
                    <text
                      x={x}
                      y={grid.top - label * 0.3}
                      fontSize={label}
                      textAnchor="middle"
                      fill="currentColor"
                      stroke="none"
                    >
                      {column + 1}
                    </text>
                  </g>
                ))}
                <text
                  x={grid.left}
                  y={grid.top - label * 0.3}
                  fontSize={label * 1.1}
                  fontWeight={700}
                  fill="currentColor"
                  stroke="none"
                >
                  {s.tableMark(index + 1)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
