'use client';

import { PageDesk, PageOutput, usePageDesk, type PageFeatures } from '@/ui/pdf-pages';
import { organizerPlan, partCount, planNote } from './logic';
import { s } from './strings';

/** Everything the page desk can do, over as many files as the limits allow. */
const FEATURES: PageFeatures = {
  reorder: true,
  rotate: true,
  remove: true,
  duplicate: true,
  blank: true,
  split: true,
  manyFiles: true,
};

export default function PdfPageOrganizer() {
  const desk = usePageDesk();
  const parts = partCount(desk.list);
  return (
    <PageDesk desk={desk} features={FEATURES} emptyTitle={s.emptyTitle} emptyHint={s.emptyHint}>
      <PageOutput
        desk={desk}
        label={parts > 1 ? s.makeParts(parts) : s.makePdf}
        note={planNote(desk.list)}
        plan={() =>
          organizerPlan(desk.list, new Map(desk.sources.map((source) => [source.id, source.name])))
        }
      />
    </PageDesk>
  );
}
