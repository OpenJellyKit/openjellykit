/** Red, green and blue from 0 to 1, as PDF counts colour. */
export type Rgb = { r: number; g: number; b: number };

/** The standard PDF font a stamp is drawn in: Helvetica, Times or Courier. */
export type StampFont = 'sans' | 'serif' | 'mono';

export type StampStyle = {
  /** Text size in points. */
  size: number;
  font: StampFont;
  color: Rgb;
  bold?: boolean;
};

/** Text drawn to a bitmap. Every measure is in points; ascent plus descent is the height. */
export type RasterText = {
  png: Uint8Array;
  width: number;
  height: number;
  ascent: number;
  descent: number;
};

/** Draws text the standard fonts cannot. `canvasTextRasterizer()` is the browser's. */
export type TextRasterizer = (text: string, style: StampStyle) => Promise<RasterText>;
