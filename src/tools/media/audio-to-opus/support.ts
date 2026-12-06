/**
 * What this browser's Opus encoder takes. Asked, never assumed: WebCodecs' AudioEncoder is
 * missing in some browsers, and present without Opus in others. Works on the page and in a worker.
 */
import { OPUS_INPUT_RATES } from './logic';

const PROBE_BITRATE = 64_000;

async function supports(sampleRate: number, numberOfChannels: number): Promise<boolean> {
  try {
    const answer = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate,
      numberOfChannels,
      bitrate: PROBE_BITRATE,
    });
    return answer.supported === true;
  } catch {
    return false;
  }
}

/** The Opus input rates the encoder accepts for this many channels; empty when it has no Opus. */
export async function opusRates(channels: number): Promise<number[]> {
  if (typeof AudioEncoder !== 'function') return [];
  const rates: number[] = [];
  for (const rate of OPUS_INPUT_RATES) {
    if (await supports(rate, channels)) rates.push(rate);
  }
  return rates;
}
