/**
 * The one place category metadata lives.
 *
 * The ids are a fixed contract: tool folders and routes all key off
 * them. Do not rename, add or remove ids. This file is pure data with no imports
 * so build scripts can load it directly.
 */

export const CATEGORY_IDS = [
  'pdf',
  'image',
  'media',
  'code',
  'data',
  'text',
  'design',
  'calc',
  'security',
  'business',
  'social',
  'files',
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export type Category = {
  id: CategoryId;
  /** Full name, e.g. "PDF & Documents". */
  name: string;
  /** Compact label for navigation. */
  short: string;
  /**
   * What the category's tools are called in a page title, e.g. "PDF Tools". It goes between a
   * tool's title and the site name when the title alone is too short for search results.
   */
  label: string;
  /** The category page's own title, before the site name. */
  pageTitle: string;
  /** One line shown in listings. */
  blurb: string;
  /** A paragraph for the category page and its meta description: 100 to 160 characters. */
  description: string;
  /** Hue (0-360, OKLCH) used for the category's accent mark. */
  hue: number;
};

export const categories: readonly Category[] = [
  {
    id: 'pdf',
    name: 'PDF & Documents',
    short: 'PDF',
    label: 'PDF Tools',
    pageTitle: 'PDF Tools: Merge, Split, Compress and Convert',
    blurb: 'Merge, split, reorder, compress and convert documents.',
    description:
      'Work on PDFs and office documents without sending them anywhere: combine files, pull out pages, change formats and tidy up scans in this browser tab.',
    hue: 18,
  },
  {
    id: 'image',
    name: 'Images',
    short: 'Images',
    label: 'Image Tools',
    pageTitle: 'Image Tools: Resize, Convert, Compress and Edit',
    blurb: 'Resize, convert, compress and edit pictures.',
    description:
      'Resize, crop, convert and compress photos and graphics. Images are decoded and re-encoded locally, so the originals never leave your device.',
    hue: 325,
  },
  {
    id: 'media',
    name: 'Audio & Video',
    short: 'Audio & Video',
    label: 'Audio & Video Tools',
    pageTitle: 'Audio and Video Tools: Trim, Convert and Extract',
    blurb: 'Trim, convert and extract audio and video.',
    description:
      'Cut clips, change formats and extract tracks from audio and video. Your browser decodes the media itself, so there is no upload queue to wait in.',
    hue: 285,
  },
  {
    id: 'code',
    name: 'Developer',
    short: 'Developer',
    label: 'Developer Tools',
    pageTitle: 'Developer Tools: Format, Encode, Decode and Test',
    blurb: 'Format, encode, decode, test and inspect.',
    description:
      'Formatters, encoders, decoders, testers and inspectors for people who write software, safe for tokens and production data because nothing is sent.',
    hue: 255,
  },
  {
    id: 'data',
    name: 'Data & Spreadsheets',
    short: 'Data',
    label: 'Data Tools',
    pageTitle: 'Data Tools: Convert and Clean CSV, JSON, YAML and XML',
    blurb: 'Convert and clean CSV, JSON, YAML, XML and sheets.',
    description:
      'Convert between tabular and structured formats, and clean, sort or reshape datasets. Parsing happens on your machine, so customer records stay private.',
    hue: 215,
  },
  {
    id: 'text',
    name: 'Text & Writing',
    short: 'Text',
    label: 'Text Tools',
    pageTitle: 'Text Tools: Count, Compare, Clean Up and Transform',
    blurb: 'Count, compare, clean up and transform text.',
    description:
      'Count words, compare drafts, change case and tidy up messy text. Useful for writers, editors and anyone pasting text between apps.',
    hue: 190,
  },
  {
    id: 'design',
    name: 'Design & Color',
    short: 'Design',
    label: 'Design Tools',
    pageTitle: 'Design Tools: Colors, Gradients, Palettes and CSS',
    blurb: 'Colors, gradients, palettes and CSS helpers.',
    description:
      'Convert colors, build gradients and palettes, and generate CSS you can paste straight into a project. Previews update as you adjust the controls.',
    hue: 160,
  },
  {
    id: 'calc',
    name: 'Calculators & Converters',
    short: 'Calculators',
    label: 'Calculators',
    pageTitle: 'Calculators and Converters for Units, Dates and Maths',
    blurb: 'Units, dates, percentages and everyday maths.',
    description:
      'Quick answers for units, dates, percentages and everyday maths. Each calculator keeps its inputs in the page address, so a result can be shared as a link.',
    hue: 130,
  },
  {
    id: 'security',
    name: 'Security & Privacy',
    short: 'Security',
    label: 'Security Tools',
    pageTitle: 'Security Tools: Passwords, Hashes, Keys and Sharing',
    blurb: 'Passwords, hashes, keys and safe sharing.',
    description:
      'Generate passwords, compute checksums and inspect credentials. Secrets are created with the browser’s cryptographic random source and never leave this page.',
    hue: 95,
  },
  {
    id: 'business',
    name: 'Business & Finance',
    short: 'Business',
    label: 'Business Tools',
    pageTitle: 'Business Tools: Loans, Invoices, Margins and Planning',
    blurb: 'Loans, invoices, margins and planning.',
    description:
      'Calculators and document builders for running a business or a household budget: repayments, margins, invoices and more, with figures that stay on your device.',
    hue: 70,
  },
  {
    id: 'social',
    name: 'Social & Marketing',
    short: 'Social',
    label: 'Social Media Tools',
    pageTitle: 'Social Media Tools: Post Images, QR Codes and Links',
    blurb: 'Post images, QR codes, links and previews.',
    description:
      'Prepare images at the right size for each network, make QR codes and build the small assets campaigns need, without handing your work to a third party.',
    hue: 45,
  },
  {
    id: 'files',
    name: 'Files & Archives',
    short: 'Files',
    label: 'File Tools',
    pageTitle: 'File Tools: Zip, Unzip, Rename and Inspect Files',
    blurb: 'Zip, unzip, rename and inspect files.',
    description:
      'Create and open archives, inspect file contents and handle batches of files. Everything is read straight from disk into memory and written back as a download.',
    hue: 350,
  },
];

const byId = new Map<string, Category>(categories.map((category) => [category.id, category]));

/**
 * Hue per category id. Server pages pass this to client components that only
 * need the colour, so those components do not import this whole file.
 */
export const categoryHues: Readonly<Record<string, number>> = Object.fromEntries(
  categories.map((category) => [category.id, category.hue]),
);

export function isCategoryId(value: string): value is CategoryId {
  return byId.has(value);
}

export function getCategory(id: CategoryId): Category {
  const category = byId.get(id);
  if (!category) throw new Error(`Unknown category "${id}"`);
  return category;
}
