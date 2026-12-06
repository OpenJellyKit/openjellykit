/** Asking this browser what it can encode and record, never assuming. Browser only. */
import { askEncodersInPage } from './ask';
import type { RenderCapabilities } from './plan';
import { capabilitiesFromAnswers, renderProbeCandidates, type ProbeInput } from './probe-plan';

/**
 * What this browser can do for a video of this size and rate, with sound of `channels` channels
 * (0 for none): the WebCodecs encoders that accept it and the types a canvas recorder takes.
 */
export async function probeRenderCapabilities(input: ProbeInput): Promise<RenderCapabilities> {
  const candidates = renderProbeCandidates(input);
  return capabilitiesFromAnswers(candidates, await askEncodersInPage(candidates));
}
