import type { QpdfPermissions } from '@/lib/vendor/qpdf';

/** How a reader may print without the owner password. */
export type PrintingLevel = 'full' | 'low' | 'none';

/**
 * What a reader may change without the owner password, as the five levels
 * PDF readers usually offer. Each level is a fixed set of qpdf's four change
 * flags, so a file can be written and read back at the same level.
 */
export type ChangingLevel = 'all' | 'comments' | 'forms' | 'assembly' | 'none';

export const PRINTING_LEVELS: readonly PrintingLevel[] = ['full', 'low', 'none'];
export const CHANGING_LEVELS: readonly ChangingLevel[] = [
  'all',
  'comments',
  'forms',
  'assembly',
  'none',
];

/** The permissions a person chooses for a new file. */
export type PdfPermissions = {
  printing: PrintingLevel;
  changing: ChangingLevel;
  /** Copy or extract text and images. */
  copying: boolean;
};

export const ALLOW_EVERYTHING: Readonly<PdfPermissions> = Object.freeze({
  printing: 'full',
  changing: 'all',
  copying: true,
});

type ChangeFlags = Pick<QpdfPermissions, 'editing' | 'annotating' | 'fillingForms' | 'assembling'>;

const CHANGE_FLAGS: Readonly<Record<ChangingLevel, Readonly<ChangeFlags>>> = {
  all: { editing: true, annotating: true, fillingForms: true, assembling: true },
  // Commenting includes filling in forms and signing, as readers present it.
  comments: { editing: false, annotating: true, fillingForms: true, assembling: false },
  forms: { editing: false, annotating: false, fillingForms: true, assembling: false },
  assembly: { editing: false, annotating: false, fillingForms: false, assembling: true },
  none: { editing: false, annotating: false, fillingForms: false, assembling: false },
};

/** The qpdf flags for a choice of permissions. */
export function toQpdfPermissions(permissions: PdfPermissions): QpdfPermissions {
  return {
    printing: permissions.printing,
    copying: permissions.copying,
    ...CHANGE_FLAGS[permissions.changing],
  };
}

/** The changing level a set of flags is, or 'custom' when it is none of the five. */
export function changingLevelOf(flags: ChangeFlags): ChangingLevel | 'custom' {
  for (const level of CHANGING_LEVELS) {
    const expected = CHANGE_FLAGS[level];
    if (
      expected.editing === flags.editing &&
      expected.annotating === flags.annotating &&
      expected.fillingForms === flags.fillingForms &&
      expected.assembling === flags.assembling
    ) {
      return level;
    }
  }
  return 'custom';
}

/** True when the flags hold back anything at all from a reader. */
export function restrictsAnything(flags: QpdfPermissions): boolean {
  return (
    flags.printing !== 'full' ||
    !flags.copying ||
    !flags.editing ||
    !flags.annotating ||
    !flags.fillingForms ||
    !flags.assembling
  );
}

export function samePermissions(a: QpdfPermissions, b: QpdfPermissions): boolean {
  return (
    a.printing === b.printing &&
    a.copying === b.copying &&
    a.editing === b.editing &&
    a.annotating === b.annotating &&
    a.fillingForms === b.fillingForms &&
    a.assembling === b.assembling
  );
}
