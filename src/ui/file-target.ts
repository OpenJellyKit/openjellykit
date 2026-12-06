'use client';

import { useEffect, useEffectEvent } from 'react';
import { registerFileTarget, registerTextTarget } from '@/lib/file-targets';
import { useToolRuntime } from './tool-runtime';

const ANY: readonly string[] = [];

export type ToolFileTarget = {
  /** MIME types, wildcards and extensions, as a file input takes them. Empty or omitted: any file. */
  accept?: readonly string[];
  /** Whether more than one file is taken at a time. Default true. */
  multiple?: boolean;
  /** Whether files pasted on the page come here too. Default true. */
  paste?: boolean;
  /** True when there is nowhere to take files at all: nothing is registered. */
  disabled?: boolean;
  /**
   * True while files cannot be taken for now (mid-run, for instance). The
   * tool is still known to take them, so the page says "not right now"
   * and keeps the files ready, where it would otherwise say the tool does
   * not take them.
   */
  paused?: boolean;
  receive: (files: File[]) => void;
};

/**
 * Makes this tool the place files go when they are dropped or pasted anywhere
 * on its page, or handed over from the file launcher.
 *
 * `Dropzone` calls this itself, and every shell's file input is a Dropzone or
 * calls it, so a tool built on a shell needs nothing. A custom layout with a
 * file input of its own calls it once, with the same function its input calls:
 *
 *   useToolFileTarget({ accept, multiple: false, receive: (files) => open(files[0]) });
 *
 * `receive` gets only files that pass `accept`, and one file at most unless
 * `multiple`. Apply the tool's limits inside it, as for any other input.
 */
export function useToolFileTarget(target: ToolFileTarget): void {
  const toolId = useToolRuntime()?.id;
  const receive = useEffectEvent(target.receive);
  const { multiple = true, paste = true, disabled = false, paused = false } = target;
  // A list written inline is a new array on every render; its contents are what matter.
  const acceptKey = (target.accept ?? ANY).join(',');

  useEffect(() => {
    if (disabled) return;
    return registerFileTarget({
      toolId,
      accept: acceptKey ? acceptKey.split(',') : ANY,
      multiple,
      paste,
      paused,
      takeFiles: (files) => receive(files),
    });
  }, [toolId, acceptKey, multiple, paste, disabled, paused]);
}

/**
 * The same for text: pasted on the page outside any field, or handed over
 * from the launcher. `TextTransformShell` and `InspectorShell` call it. When
 * the tool's meta.ts declares file kinds and nothing on the page registers a
 * file target, a file of those kinds is read as text and arrives here too.
 */
export function useToolTextTarget(receive: (text: string) => void, enabled = true): void {
  const runtime = useToolRuntime();
  const toolId = runtime?.id;
  const take = useEffectEvent(receive);
  // A tool that declares text files and shows only a text field still gets
  // them: the page reads a file that fits and gives its text to this target.
  const acceptKey = (runtime?.files?.accept ?? ANY).join(',');
  const declaresFiles = runtime?.files !== undefined;

  useEffect(() => {
    if (!enabled) return;
    return registerTextTarget({
      toolId,
      ...(declaresFiles ? { accept: acceptKey ? acceptKey.split(',') : ANY } : {}),
      takeText: (text) => take(text),
    });
  }, [toolId, enabled, acceptKey, declaresFiles]);
}
