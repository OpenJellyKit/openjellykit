'use client';

import { useEffect, useRef } from 'react';
import { VisualShell } from '@/shells';
import { background, buildCss, previewAnimation, radiusValue } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function BlobPreview({ values }: { values: Options }) {
  const blob = useRef<HTMLDivElement>(null);
  const radius = radiusValue(values);
  const { keyframes, duration } = previewAnimation(values);
  const frames = JSON.stringify(keyframes);

  useEffect(() => {
    const element = blob.current;
    if (!values.animate || !element || typeof element.animate !== 'function') return;
    // People who ask for less motion get the still shape; the copied CSS does the same.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const animation = element.animate(JSON.parse(frames) as Keyframe[], {
      duration,
      iterations: Infinity,
      easing: 'ease-in-out',
    });
    return () => animation.cancel();
  }, [values.animate, frames, duration]);

  const size = Math.max(1, Math.round(values.size));
  return (
    // The shape and colors are the tool's output, so they are inline styles.
    <div
      className="flex min-h-80 w-full items-center justify-center overflow-hidden rounded-md p-6"
      style={{ background: values.page }}
    >
      <div
        ref={blob}
        role="img"
        aria-label={values.animate ? s.altAnimated(radius) : s.alt(radius)}
        className="max-w-full shrink-0"
        style={{
          width: size,
          aspectRatio: '1 / 1',
          background: background(values),
          borderRadius: radius,
        }}
      />
    </div>
  );
}

export default function CssBlobGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <BlobPreview values={values} />}
      code={(values) => [
        { label: 'CSS', text: buildCss(values), filename: 'blob.css' },
        { label: s.radiusValue, text: radiusValue(values) },
      ]}
    />
  );
}
