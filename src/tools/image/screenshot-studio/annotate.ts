/*
 * Everything annotation needs, as one module: the layer that takes the pointer and the keyboard,
 * the painter that draws marks, and the handful of mark functions the tool itself calls. It is
 * fetched when someone first reaches for the studio (Tool.tsx), not when the page opens: a
 * visitor who only wants a backdrop never pays for it.
 */

export { Annotator, type AnnotatorProps, type StageTool } from './Annotator';
export { centredMark, markName, putMark, recolorMark, removeMark } from './marks';
export { painter } from './paint-marks';
