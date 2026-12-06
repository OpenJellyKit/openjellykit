import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/pixel-art-editor', {
  // Options
  width: 'Canvas width',
  height: 'Canvas height',
  px: 'px',
  mirror: 'Mirror',
  mirrorNone: 'Off',
  mirrorX: 'Left–right',
  mirrorY: 'Top–bottom',
  mirrorBoth: 'Both',
  grid: 'Show grid',
  scale: 'Export scale',
  scaleHelp: 'Each pixel becomes a square this many pixels wide.',
  palette: 'Palette',
  basic: 'Basic',
  earth: 'Earth',
  greys: 'Greys',

  // Tools
  tool: 'Tool',
  pencil: 'Pencil',
  eraser: 'Eraser',
  fill: 'Fill',
  picker: 'Picker',
  line: 'Line',
  rect: 'Rectangle',
  color: 'Color',
  swatches: 'Swatches',
  inDrawing: 'In this drawing',
  useColor: (hex: string) => `Use ${hex}`,

  // Panes and actions
  drawingTitle: 'Drawing',
  layersTitle: 'Layers',
  exportTitle: 'Export',
  canvasTitle: 'Canvas',
  undo: 'Undo',
  redo: 'Redo',
  clearLayer: 'Clear layer',
  newDrawing: 'New drawing',
  loadSample: 'Load sample',
  applySize: 'Resize canvas',
  resizeHelp: 'Crops or extends from the top-left corner. Undo brings back anything cropped.',
  addLayer: 'Add layer',
  removeLayer: 'Delete layer',
  layerUp: 'Move layer up',
  layerDown: 'Move layer down',
  mergeDown: 'Merge down',
  layerName: (id: number) => `Layer ${id}`,
  showLayer: (name: string) => `Show ${name}`,
  hideLayer: (name: string) => `Hide ${name}`,
  hiddenBadge: 'Hidden',
  downloadPng: 'Download PNG',
  downloadGif: 'Download GIF',
  outputSize: (width: number, height: number) => `${width} × ${height} pixels`,
  openImage: 'Open a PNG or GIF',
  openHint: 'Up to 128 × 128 pixels. Opening replaces the current drawing; Undo brings it back.',

  // Canvas
  canvasLabel: (width: number, height: number) => `Pixel canvas, ${width} by ${height}`,
  canvasHelp:
    'Draw with a mouse, pen or finger. With the keyboard: arrow keys move the cursor, Space or Enter uses the tool. Line and Rectangle take two presses, one at each end.',
  cursorAt: (column: number, row: number, color: string) =>
    `Column ${column}, row ${row}: ${color}`,
  emptyCell: 'empty',
  anchorSet: 'Start point set. Move to the other end and press Space again.',

  // Messages
  notAColor: (text: string) => `“${text}” is not a color. Use the form #rrggbb.`,
  tooManyLayers: (max: number) => `A drawing can have up to ${max} layers.`,
  tooLargeToImport: (width: number, height: number, max: number) =>
    `This image is ${width} × ${height} pixels. The editor opens images up to ${max} × ${max}; shrink it first.`,
  emptyImage: 'This image has no pixels.',
  tooManyColors: (count: number, max: number) =>
    `This drawing uses ${count} colors, and a GIF can hold ${max} here. Save it as PNG, or use fewer colors.`,
  unreadable: 'This file could not be opened as an image. Try a PNG or GIF.',
  noCanvas: 'This browser could not create a drawing surface.',
});
