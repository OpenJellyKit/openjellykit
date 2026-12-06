'use client';

import { num } from '@/engines/svg-shape';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import {
  backgroundImage,
  borderCss,
  borderOf,
  borderSvgFile,
  isInvisible,
  previewBox,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function BorderPreview({ values }: { values: Options }) {
  const { width, height } = previewBox(values);
  const border = borderOf(values);
  // People who ask for less motion see the still border; the copied CSS does the same.
  const animated = values.animate && !reducedMotion();
  const describe = values.animate ? s.altAnimated : s.alt;
  return (
    // The border is the tool's output, so it is applied as an inline style.
    <div
      className="flex min-h-64 w-full items-center justify-center overflow-hidden rounded-md p-6"
      style={{ background: values.page }}
    >
      <div
        role="img"
        aria-label={describe(num(border.dash), num(border.gap), num(border.width))}
        className="max-w-full shrink-0"
        style={{
          width,
          height,
          borderRadius: border.radius,
          backgroundImage: backgroundImage(values, animated),
        }}
      />
    </div>
  );
}

export default function DashedBorderGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <BorderPreview values={values} />}
      code={(values) => [
        { label: s.css, text: borderCss(values), filename: 'dashed-border.css' },
        { label: s.svg, text: borderSvgFile(values), filename: 'dashed-border.svg' },
      ]}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'dashed-border.svg',
          mime: 'image/svg+xml',
          build: () => borderSvgFile(values),
        },
      ]}
      footer={(values) => (isInvisible(values) ? <Notice tone="warn">{s.invisible}</Notice> : null)}
    />
  );
}
