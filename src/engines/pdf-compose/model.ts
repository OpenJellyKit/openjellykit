/**
 * The document model: what a tool hands the engine. Plain data, so it can be
 * built on the main thread (from text, Markdown or HTML) and posted to a worker.
 */

/** A piece of text with one style. */
export type Inline = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Inline code: monospace on a light background. */
  code?: boolean;
  strike?: boolean;
  /** http, https or mailto only; anything else is drawn as plain text. */
  link?: string;
};

export type ListItem = {
  blocks: Block[];
  /** A task-list item: drawn with a box, ticked when true. */
  checked?: boolean;
};

export type Alignment = 'left' | 'center' | 'right';

export type TableCell = Inline[];

export type ImageFormat = 'jpeg' | 'png';

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: Inline[] }
  /**
   * A paragraph. A "\n" inside its text is a line break the source asked for
   * (a <br>, or a line of plain text when line breaks are kept).
   */
  | { type: 'paragraph'; inlines: Inline[] }
  | { type: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { type: 'code'; text: string }
  | { type: 'quote'; blocks: Block[] }
  | {
      type: 'table';
      /** The header row, or empty for a table without one. */
      header: TableCell[];
      rows: TableCell[][];
      /** Per column; missing columns are left-aligned. */
      align?: Alignment[];
    }
  | {
      type: 'image';
      data: Uint8Array;
      format: ImageFormat;
      /** Stored pixel size, before any EXIF rotation. */
      pixelWidth: number;
      pixelHeight: number;
      /** EXIF orientation, 1 to 8, for JPEGs embedded as they are. Default 1. */
      orientation?: number;
      alt?: string;
      /** Wanted width in points; never wider than the text column. */
      width?: number;
    }
  | { type: 'rule' }
  | { type: 'pageBreak' };

export type ImageBlock = Extract<Block, { type: 'image' }>;

export type Margins = { top: number; right: number; bottom: number; left: number };

export type PageSetup = {
  /** Page width and height in points (1/72 inch), already the right way up. */
  width: number;
  height: number;
  margins: Margins;
  /** Body text size in points. */
  fontSize: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  /** Space between paragraphs, as a multiple of the font size. Default 0.75. */
  paragraphSpacing?: number;
  /** Body text in monospace (plain text tools). Code is always monospace. */
  monospace?: boolean;
  /**
   * Text centred in the top and bottom margins of every page. `{page}` and
   * `{pages}` are replaced by the page number and the page count.
   */
  header?: string;
  footer?: string;
  /** Document metadata. */
  title?: string;
  author?: string;
};

/** Page numbers in header and footer text. */
export const PAGE_TOKEN = '{page}';
export const PAGES_TOKEN = '{pages}';
