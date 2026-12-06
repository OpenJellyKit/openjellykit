'use client';

import { VisualShell } from '@/shells';
import { buildReadme, readmeBlocks } from './logic';
import { fields } from './options';
import { ReadmePreview } from './Preview';
import { s } from './strings';

export default function ReadmeGenerator() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      previewTitle={s.previewTitle}
      preview={(values) => <ReadmePreview blocks={readmeBlocks(values)} />}
      code={(values) => [{ label: s.markdown, text: buildReadme(values), filename: 'README.md' }]}
    />
  );
}
