/**
 * QR-matrix engine: turns a payload into a QR module grid and lays it out for
 * drawing, as a canvas fill list or as a compact SVG.
 *
 * Used by tools that encode a structured payload (a Wi-Fi network, a contact
 * card). The payload itself is the tool's business; this engine only encodes
 * it. Pure barrel so callers that only draw or decode do not bundle `qrcode`.
 */
export { decodeQrPixels } from './decode';
export {
  darkRuns,
  drawQr,
  layoutQr,
  matrixToPixels,
  qrToSvg,
  type FillTarget,
  type QrLayout,
  type Run,
} from './draw';
export { encodeQr, MAX_QR_CHARACTERS, type ErrorCorrection, type QrMatrix } from './encode';
