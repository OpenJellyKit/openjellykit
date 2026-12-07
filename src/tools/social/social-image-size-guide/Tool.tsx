'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { downloadBlob } from '@/lib/download';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import { CalculatorShell } from '@/shells';
import { Button, ErrorNotice, Pane, Select } from '@/ui';
import {
  calculate,
  filterSizes,
  platformName,
  sizeName,
  templateFileName,
  templateLayout,
  type SizeEntry,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const PAPER = code`#eef1f5`;
const GRID = code`#d5dbe3`;
const INK = code`#3b4552`;
const GUIDE = code`#c2410c`;
const FONT = code`system-ui, -apple-system, Segoe UI, sans-serif`;

async function buildTemplate(entry: SizeEntry): Promise<Blob> {
  const layout = templateLayout(entry);
  const canvas = createCanvas(layout.width, layout.height);
  try {
    const ctx = context2d(canvas);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, layout.width, layout.height);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (let x = layout.grid; x < layout.width; x += layout.grid) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, layout.height);
      ctx.stroke();
    }
    for (let y = layout.grid; y < layout.height; y += layout.grid) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(layout.width, y + 0.5);
      ctx.stroke();
    }
    const line = Math.max(2, Math.round(layout.fontPx / 8));
    ctx.strokeStyle = GUIDE;
    ctx.fillStyle = GUIDE;
    ctx.lineWidth = line;
    ctx.setLineDash([line * 4, line * 3]);
    const small = Math.max(10, Math.round(layout.fontPx * 0.6));
    ctx.font = code`600 ${small}px ${FONT}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    if (layout.safe) {
      const { x, y, width, height } = layout.safe;
      ctx.strokeRect(x + line / 2, y + line / 2, width - line, height - line);
      ctx.fillText(s.safeArea, x + line * 3, y + line * 3);
    }
    if (layout.circle) {
      const { cx, cy, r } = layout.circle;
      ctx.beginPath();
      ctx.arc(cx, cy, r - line / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(s.circleCrop, line * 2, line * 2);
    }
    ctx.setLineDash([]);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxWidth = layout.width * 0.9;
    ctx.font = code`700 ${layout.fontPx}px ${FONT}`;
    ctx.fillText(
      s.pixels(entry.width, entry.height),
      layout.width / 2,
      layout.height / 2,
      maxWidth,
    );
    ctx.font = code`400 ${small}px ${FONT}`;
    ctx.fillText(
      s.templateCaption(platformName(entry.platform), sizeName(entry.id)),
      layout.width / 2,
      layout.height / 2 + layout.fontPx,
      maxWidth,
    );
    return await canvasToBlob(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}

function TemplatePanel({ values }: { values: Options }) {
  const entries = filterSizes(values);
  const [chosen, setChosen] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const entry = entries.find((e) => e.id === chosen) ?? entries[0];
  if (!entry) return null;

  async function download(target: SizeEntry) {
    setBusy(true);
    setError(null);
    try {
      downloadBlob(await buildTemplate(target), templateFileName(target));
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pane title={s.templateTitle}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-soft">{s.templateIntro}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Select
              label={s.templateFor}
              value={entry.id}
              onChange={(value) => setChosen(value)}
              options={entries.map((e) => ({
                value: e.id,
                label: s.templateCaption(platformName(e.platform), sizeName(e.id)),
              }))}
            />
          </div>
          <Button
            variant="primary"
            icon={<Download aria-hidden="true" />}
            disabled={busy}
            onClick={() => void download(entry)}
          >
            {s.downloadTemplate}
          </Button>
        </div>
        {error ? <ErrorNotice error={error} /> : null}
      </div>
    </Pane>
  );
}

export default function SocialImageSizeGuide() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
      resultExtra={(values) => <TemplatePanel values={values} />}
    />
  );
}
