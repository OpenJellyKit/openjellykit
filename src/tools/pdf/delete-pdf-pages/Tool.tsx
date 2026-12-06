'use client';

import { PageDesk, PageOutput, usePageDesk, type PageFeatures } from '@/ui/pdf-pages';
import { deletionNote, deletionPlan } from './logic';
import { s } from './strings';

/** A tap marks a page for deletion; pages keep their numbers because nothing moves. */
const FEATURES: PageFeatures = { tap: 'mark', remove: true };

export default function DeletePdfPages() {
  const desk = usePageDesk();
  return (
    <PageDesk desk={desk} features={FEATURES} emptyTitle={s.emptyTitle} emptyHint={s.emptyHint}>
      <PageOutput
        desk={desk}
        label={s.makePdf}
        note={deletionNote(desk.list)}
        plan={() => deletionPlan(desk.list, desk.sources[0]?.name ?? '')}
      />
    </PageDesk>
  );
}
