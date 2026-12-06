/**
 * The UI kit. Tools import everything visual from here:
 *
 *   import { Button, Pane, Notice, toast } from '@/ui';
 *
 * Reference: docs/SHELLS.md
 */
export { Button, IconButton, buttonClass } from './Button';
export type { ButtonProps, ButtonSize, ButtonVariant, IconButtonProps } from './Button';

export {
  ColorInput,
  FieldShell,
  NumberInput,
  Segmented,
  Select,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from './controls';
export type {
  ColorInputProps,
  NumberInputProps,
  SegmentedProps,
  SelectProps,
  SliderProps,
  TextAreaProps,
  TextInputProps,
  ToggleProps,
} from './controls';

export { FieldsForm } from './FieldsForm';
export type { FieldsFormProps } from './FieldsForm';

export { Card, Pane, ToolLayout } from './Pane';
export type { PaneProps } from './Pane';

export { Badge, EmptyState, ErrorNotice, Kbd, Notice, Skeleton, Spinner } from './feedback';
export type { EmptyStateProps, NoticeProps } from './feedback';

export { ProgressBar } from './ProgressBar';
export type { ProgressBarProps } from './ProgressBar';

export { ChangeMark } from './ChangeMark';
export { DrawnCheck } from './marks';
export { useListMotion } from './list-motion';
export { useSlidingThumb } from './sliding-thumb';

export { CopyButton, DownloadButton } from './actions';
export type { CopyButtonProps, DownloadButtonProps } from './actions';

export { Dropzone } from './Dropzone';
export type { DropzoneProps } from './Dropzone';

export { FileName } from './FileName';
export { PrintFooter, PrintInputs, printPage } from './PrintSheet';

export { ResultBar } from './ResultBar';
export { LazyResultBar, preloadResultBar } from './LazyResultBar';
export type { LazyResultBarProps } from './LazyResultBar';
export { StandingResult } from './StandingResult';
export type { StandingResultProps } from './StandingResult';
export type { NextTool, ResultBarProps, ResultBarStatus, SaveAlternative } from './ResultBar';

export { Readout } from './Readout';
export { ReadoutStatus } from './ReadoutStatus';
export { SafeHtml } from './SafeHtml';
export { toast } from './toast';

export {
  useDebouncedValue,
  useFieldIds,
  useFieldValues,
  useLiveResult,
  useMounted,
  useObjectUrl,
  useRunShortcut,
  useStoredState,
} from './hooks';
export type { FieldState, FieldValuesOptions, LiveResult } from './hooks';

export { ToolRuntimeProvider, useToolRuntime } from './tool-runtime';
export type { ToolRuntime } from './tool-runtime';
export { useInputLimits } from './input-limits';
export type { InputLimits } from './input-limits';
export { useToolFileTarget, useToolTextTarget } from './file-target';
export type { ToolFileTarget } from './file-target';
