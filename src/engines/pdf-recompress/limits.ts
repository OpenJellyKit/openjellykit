/**
 * 4096 x 4096: the largest canvas iPhones draw. Images larger than this are
 * not decoded through a canvas, and no image is encoded larger than this.
 */
export const CANVAS_PIXEL_LIMIT = 16_777_216;
