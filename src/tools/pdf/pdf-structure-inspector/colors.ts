import {
  colorModel,
  formatPageList,
  inspectPdf,
  type ColorModel,
  type ColorSpaceFact,
  type ColorSpaceSource,
  type ImageFact,
  type PdfInspection,
} from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

/** The table renders every row it gets; past this the page would slow down. */
export const MAX_IMAGE_ROWS = 500;

export async function inspectColors(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildColorsReadout(await inspectPdf(bytes, { signal }));
}

const MODEL_ORDER: ColorModel[] = ['rgb', 'cmyk', 'gray', 'spot', 'lab', 'other'];
const MODEL_LABELS: Record<ColorModel, string> = {
  gray: s.colorsModelGray,
  rgb: s.colorsModelRgb,
  cmyk: s.colorsModelCmyk,
  lab: s.colorsModelLab,
  spot: s.colorsModelSpot,
  other: s.colorsModelOther,
};
const SOURCE_LABELS: Record<ColorSpaceSource, string> = {
  resource: s.colorsSourceResource,
  shading: s.colorsSourceShading,
  group: s.colorsSourceGroup,
};

const count = (value: number | null) => (value === null ? s.colorsUnknownValue : String(value));

/** A color space in words, base spaces included. */
export function colorSpaceLabel(space: ColorSpaceFact): string {
  const base = space.base ? colorSpaceLabel(space.base) : s.colorsCsNone;
  switch (space.family) {
    case 'ICCBased':
      return space.profile
        ? s.colorsCsIccNamed(count(space.components), space.profile)
        : s.colorsCsIcc(count(space.components));
    case 'Indexed':
      return s.colorsCsIndexed(count(space.colors), base);
    case 'Separation':
      return s.colorsCsSeparation(space.colorants[0] ?? s.colorsUnknownValue, base);
    case 'DeviceN':
      return s.colorsCsDeviceN(space.colorants.join(s.colorsListJoin), base);
    case 'Pattern':
      return space.base ? s.colorsCsPatternOn(base) : s.colorsCsPattern;
    default:
      return space.family;
  }
}

export function imageColorLabel(image: ImageFact): string {
  let label: string;
  if (image.stencilMask) label = s.colorsCsStencil;
  else if (image.colorSpace) label = colorSpaceLabel(image.colorSpace);
  else if (image.filters.includes('JPXDecode')) label = s.colorsCsInImage;
  else label = s.colorsCsNone;
  return image.masked ? s.colorsWithMask(label) : label;
}

/** Spot colorant names, excluding the process inks and the special `All`/`None`. */
function spotNames(spaces: ColorSpaceFact[]): string[] {
  const process = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'All', 'None']);
  const names = new Set<string>();
  const visit = (space: ColorSpaceFact | null) => {
    if (!space) return;
    for (const name of space.colorants) if (!process.has(name)) names.add(name);
    visit(space.base);
  };
  spaces.forEach(visit);
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function buildColorsReadout(result: PdfInspection): Readout {
  const resources = result.resources;
  const document = result.document;
  if (!resources || !document) {
    return {
      summary: { tone: 'warn', text: s.colorsSummaryLocked },
      sections: [{ kind: 'note', tone: 'info', text: s.colorsLockedHint }],
    };
  }
  const pictures = resources.images.filter((image) => !image.stencilMask);
  const imageModels = new Map<ColorModel, number>();
  for (const image of pictures) {
    if (!image.colorSpace) continue;
    const model = colorModel(image.colorSpace);
    imageModels.set(model, (imageModels.get(model) ?? 0) + 1);
  }
  const allSpaces = [
    ...resources.images.flatMap((image) => (image.colorSpace ? [image.colorSpace] : [])),
    ...resources.colorSpaces.map((use) => use.colorSpace),
  ];
  const models = new Set(allSpaces.map(colorModel));
  const modelList = MODEL_ORDER.filter((model) => models.has(model)).map(
    (model) => MODEL_LABELS[model],
  );

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.colorsImages, value: String(pictures.length) },
        ...(['rgb', 'cmyk', 'gray', 'spot'] as const).map((model) => ({
          label: MODEL_LABELS[model],
          value: String(imageModels.get(model) ?? 0),
        })),
      ],
    },
  ];

  if (resources.images.length > 0) {
    sections.push({
      kind: 'table',
      title: s.colorsImagesTitle,
      columns: [s.colorsPage, s.colorsSize, s.colorsColorSpace, s.colorsBits, s.colorsCompression],
      rows: resources.images
        .slice(0, MAX_IMAGE_ROWS)
        .map((image) => [
          formatPageList(image.pages),
          s.colorsPixels(count(image.width), count(image.height)),
          imageColorLabel(image),
          count(image.bitsPerComponent),
          image.filters.length > 0 ? image.filters.join(s.colorsListJoin) : s.colorsNone,
        ]),
      numeric: [3],
    });
    if (resources.images.length > MAX_IMAGE_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.colorsImageRowsCapped(MAX_IMAGE_ROWS, resources.images.length),
      });
    }
  }

  if (resources.colorSpaces.length > 0) {
    sections.push({
      kind: 'table',
      title: s.colorsOtherTitle,
      columns: [s.colorsColorSpace, s.colorsUsedAs, s.colorsPage],
      rows: resources.colorSpaces.map((use) => [
        colorSpaceLabel(use.colorSpace),
        SOURCE_LABELS[use.source],
        formatPageList(use.pages),
      ]),
    });
  }

  const intents = document.outputIntents;
  if (intents.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.colorsOutputIntentTitle,
      rows: intents.flatMap((intent) => [
        { label: s.colorsOutputType, value: intent.subtype ?? s.colorsUnknownValue, mono: true },
        { label: s.colorsOutputCondition, value: intent.condition ?? s.colorsUnknownValue },
        { label: s.colorsOutputProfile, value: intent.profile ?? s.colorsUnknownValue },
      ]),
    });
  }

  const byType = new Map<
    string,
    { total: number; printable: number; hidden: number; pages: number[] }
  >();
  for (const annotation of resources.annotations) {
    const entry = byType.get(annotation.subtype) ?? {
      total: 0,
      printable: 0,
      hidden: 0,
      pages: [],
    };
    entry.total += 1;
    if (annotation.printable) entry.printable += 1;
    if (annotation.hidden) entry.hidden += 1;
    entry.pages.push(annotation.page);
    byType.set(annotation.subtype, entry);
  }
  if (byType.size > 0) {
    sections.push({
      kind: 'table',
      title: s.colorsAnnotationsTitle,
      columns: [s.colorsAnnotationType, s.colorsCount, s.colorsPrints, s.colorsPage],
      rows: [...byType.entries()]
        .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
        .map(([type, entry]) => [
          type,
          String(entry.total),
          s.colorsPrintsCount(entry.printable, entry.total),
          formatPageList(entry.pages),
        ]),
      numeric: [1],
    });
  }

  const rgbImages = imageModels.get('rgb') ?? 0;
  if (rgbImages > 0)
    sections.push({ kind: 'note', tone: 'info', text: s.colorsRgbNote(rgbImages) });
  if (models.has('rgb') && models.has('cmyk')) {
    sections.push({ kind: 'note', tone: 'info', text: s.colorsCmykRgbNote });
  }
  const spots = spotNames(allSpaces);
  if (spots.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.colorsSpotNote(spots.join(s.colorsListJoin)),
    });
  }
  // Links never print and are not meant to; only count annotations that put marks on a page.
  const unprintable = resources.annotations.filter(
    (annotation) =>
      !annotation.printable &&
      !annotation.hidden &&
      annotation.subtype !== 'Link' &&
      annotation.subtype !== 'Popup',
  ).length;
  if (unprintable > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.colorsAnnotationsNote(unprintable) });
  }
  if (intents.length === 0 && allSpaces.length > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.colorsNoOutputIntentNote });
  }
  if (resources.truncated)
    sections.push({ kind: 'note', tone: 'warn', text: s.colorsTruncatedNote });
  sections.push({ kind: 'note', tone: 'info', text: s.colorsScopeNote });

  return {
    summary: {
      tone: 'info',
      text:
        modelList.length > 0
          ? s.colorsSummary(pictures.length, modelList.join(s.colorsListJoin))
          : s.colorsSummaryNoColor(pictures.length),
    },
    sections,
  };
}
