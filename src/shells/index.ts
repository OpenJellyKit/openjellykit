/**
 * Tool shells: one per interaction pattern. Pick the one that matches the tool
 * and supply the logic; the shell provides the layout, states and affordances.
 *
 *   TextTransformShell   text in, text out, live
 *   FileConverterShell   files in, files out, queued
 *   GeneratorShell       options in, values out, on demand
 *   CalculatorShell      form in, figures out, shareable
 *   InspectorShell       text or file in, structured readout out
 *   VisualShell          controls and preview, export
 *
 * Reference with examples: docs/SHELLS.md
 */
export { TextTransformShell } from './TextTransformShell';
export type { TextTransformOutput, TextTransformShellProps } from './TextTransformShell';

export { FileConverterShell } from './FileConverterShell';
export type {
  FileConverterCombineProps,
  FileConverterEachProps,
  FileConverterShellProps,
  FileJobContext,
} from './FileConverterShell';

export { GeneratorShell } from './GeneratorShell';
export type { GeneratorShellProps } from './GeneratorShell';

export { CalculatorShell } from './CalculatorShell';
export type { CalculatorShellProps } from './CalculatorShell';

export { InspectorShell } from './InspectorShell';
export type { InspectorContext, InspectorShellProps, InspectorSubject } from './InspectorShell';

export { VisualShell } from './VisualShell';
export type {
  CanvasEnvironment,
  CanvasSize,
  ImageFormat,
  VisualCanvas,
  VisualCode,
  VisualExport,
  VisualShellProps,
} from './VisualShell';
