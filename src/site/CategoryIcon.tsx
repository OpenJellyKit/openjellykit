import type { CSSProperties } from 'react';
import { getCategory, type CategoryId } from '@/content/categories';
import { cx } from '@/lib/cx';
import {
  Archive,
  Braces,
  BriefcaseBusiness,
  Calculator,
  Clapperboard,
  FileText,
  ImageIcon,
  Megaphone,
  Palette,
  ShieldCheck,
  Table2,
  Type,
  type SiteIcon,
} from './icons';

const ICONS: Record<CategoryId, SiteIcon> = {
  pdf: FileText,
  image: ImageIcon,
  media: Clapperboard,
  code: Braces,
  data: Table2,
  text: Type,
  design: Palette,
  calc: Calculator,
  security: ShieldCheck,
  business: BriefcaseBusiness,
  social: Megaphone,
  files: Archive,
};

/** The tinted square mark for a category. Decorative: pair it with the name. */
export function CategoryMark({
  id,
  size = 'md',
  className,
}: {
  id: CategoryId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const Icon = ICONS[id];
  const { hue } = getCategory(id);
  return (
    <span
      aria-hidden="true"
      style={{ '--hue': hue } as CSSProperties}
      className={cx(
        'cat-tint inline-flex shrink-0 items-center justify-center',
        size === 'sm' && 'size-6 rounded-sm [&>svg]:size-3.5',
        size === 'md' && 'size-9 rounded-md [&>svg]:size-[1.125rem]',
        size === 'lg' && 'size-12 rounded-lg [&>svg]:size-6',
        className,
      )}
    >
      <Icon strokeWidth={1.75} />
    </span>
  );
}

/** A small colored dot for dense lists. */
export function CategoryDot({ id, className }: { id: CategoryId; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ '--hue': getCategory(id).hue } as CSSProperties}
      className={cx('cat-dot inline-block size-2 shrink-0 rounded-full', className)}
    />
  );
}
