'use client';

import { InspectorShell } from '@/shells';
import { s } from './strings';

export default function VideoMetadata() {
  return (
    <InspectorShell
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.reading);
        const [{ playbackType, readMediaFile }, { buildReadout }, { probeInBrowser }] =
          await Promise.all([
            import('@/engines/media-container'),
            import('./logic'),
            import('./probe'),
          ]);
        signal.throwIfAborted();
        const info = await readMediaFile(file, { signal });
        signal.throwIfAborted();
        progress(null, s.askingBrowser);
        const browser = await probeInBrowser(file, playbackType(info), signal);
        return buildReadout(info, { name: file.name, size: file.size }, browser);
      }}
    />
  );
}
