'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { FieldValue } from '@/lib/fields';
import type { ToolLimits } from '@/lib/tool';

/**
 * What a tool page tells the tool it is hosting. Plain data, worked out on
 * the server from meta.ts and handed to the tool host, so a tool never names
 * its own id and never repeats in code what its meta already declares.
 */
export type ToolRuntime = {
  /** Id of the page's tool: on a preset route, the preset's own id. */
  id: string;
  title: string;
  /** Id of the tool whose code is running. Differs from `id` on a preset route. */
  host: string;
  /** Starting values for the tool's fields. Set on preset routes. */
  initialValues?: Readonly<Record<string, FieldValue>>;
  /**
   * Present when `accepts` names file kinds. `accept` is that list expanded to
   * what a file input understands (MIME types and dotted extensions); an empty
   * list means any file.
   */
  files?: { accept: readonly string[]; minFiles: number; maxFiles?: number };
  /** The tool's declared limits. Read them through `useInputLimits`. */
  limits?: ToolLimits;
  /**
   * Tools that take what this one makes, worded with the action each performs
   * ("Compress"). Shown as the Next row of the result bar; absent until the
   * tool page works them out.
   */
  next?: readonly { id: string; title: string; action: string }[];
};

const RuntimeContext = createContext<ToolRuntime | null>(null);

export function ToolRuntimeProvider({
  value,
  children,
}: {
  value: ToolRuntime | null;
  children: ReactNode;
}) {
  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}

/**
 * The runtime of the tool being shown, or null outside a tool page (in a unit
 * test, for instance). Shells read it for you; a custom layout calls it to
 * learn its starting values and what it accepts.
 */
export function useToolRuntime(): ToolRuntime | null {
  return useContext(RuntimeContext);
}
