import type { Options } from './options';
import { dockerRunToCompose } from './toCompose';
import { composeToDockerRun } from './toRun';

export type { Options };
export { dockerRunToCompose, serviceName } from './toCompose';
export { composeToDockerRun, durationSeconds } from './toRun';

export type ConversionResult = { output: string; notes: string[] };

/** docker run to Compose, or Compose back to docker run, as the direction says. */
export async function convert(input: string, options: Options): Promise<ConversionResult> {
  if (input.trim() === '') return { output: '', notes: [] };
  return options.direction === 'toRun' ? composeToDockerRun(input) : dockerRunToCompose(input);
}
