/**
 * Screenshot frame engine: lays out and draws original vector frames (browser, Mac and Windows
 * windows, a phone, a laptop) around a screenshot on a 2D canvas. Framework-free; the layout
 * functions run anywhere, the drawing functions need a canvas context. See README.md.
 */

export {
  drawFrame,
  paintSampleScreen,
  traceRoundRect,
  type Context2D,
  type DrawEnv,
  type FrameLook,
  type FrameTheme,
  type PaintScreen,
} from './draw';
export {
  FRAME_KINDS,
  layoutFrame,
  lidRow,
  MAX_SIDE,
  planFrame,
  projectedHeight,
  type Circle,
  type FrameKind,
  type FrameLayout,
  type FrameOptions,
  type FramePlan,
  type LaptopParts,
  type PhoneParts,
  type Rect,
  type Size,
  type WindowParts,
} from './layout';
export { fitText, graphemes } from './text';
