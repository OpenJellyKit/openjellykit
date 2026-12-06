'use client';

import { PageDesk, PageOutput, usePageDesk, type PageFeatures } from '@/ui/pdf-pages';
import { orderNote, reorderPlan } from './logic';
import { s } from './strings';

/** Moving pages is all this tool does: drag, keyboard, reverse, original order. */
const FEATURES: PageFeatures = { reorder: true };

export default function ReorderPdfPages() {
  const desk = usePageDesk();
  return (
    <PageDesk desk={desk} features={FEATURES} emptyTitle={s.emptyTitle} emptyHint={s.emptyHint}>
      <PageOutput
        desk={desk}
        label={s.makePdf}
        note={orderNote(desk.list)}
        plan={() => reorderPlan(desk.list, desk.sources[0]?.name ?? '')}
      />
    </PageDesk>
  );
}
