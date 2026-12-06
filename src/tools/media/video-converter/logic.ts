import {
  makeRequest,
  NO_CAPABILITIES,
  planJob,
  type JobRequest,
  type OutputChoice,
  type Plan,
  type SourceFacts,
  type VideoEncodeCodec,
} from '@/engines/video-transcode';
import { baseName, extensionOf } from '@/lib/files';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The video codec these options ask for. */
export function codecFor(options: Options): VideoEncodeCodec {
  if (options.format === 'mp4') return 'avc';
  return options.webmCodec;
}

/** The engine request: a named codec (which sets the container), re-encoding forced if asked. */
export function requestFor(options: Options): JobRequest {
  const videoCodec = codecFor(options);
  return makeRequest({
    videoCodec,
    reencode: videoCodec === 'avc' && options.method === 'reencode',
  });
}

/**
 * Whether the picture can go into an MP4 without re-encoding: an MP4 or MOV whose index was read
 * and whose picture is already H.264. The planner decides the same; this is asked without codecs.
 */
export function copiesToMp4(facts: SourceFacts): boolean {
  try {
    return (
      planJob(facts, makeRequest({ videoCodec: 'avc' }), NO_CAPABILITIES).video.mode === 'copy'
    );
  } catch {
    return false;
  }
}

/** "clip.MOV" -> "clip.mp4"; "clip.mp4" to MP4 -> "clip-converted.mp4". */
export function outputName(name: string, extension: string): string {
  const same = extensionOf(name) === extension;
  return `${baseName(name)}${same ? '-converted' : ''}.${extension}`;
}

export function progressLabel(plan: Plan): string {
  if (plan.video.mode === 'copy') return s.copying;
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** "MOV · H.264 · 1:15", from what the index says. */
export function describeFacts(facts: SourceFacts): string | undefined {
  if (facts.duration === null) return undefined;
  const video = facts.video;
  const codec = video?.codec ? s.codecName(video.family, video.codec) : s.unknownCodec;
  return s.facts(facts.container.toUpperCase(), codec, formatDuration(facts.duration));
}

/** One line per output this browser can or cannot make, with the reason. */
export function describeChoices(choices: OutputChoice[], copyable: boolean): ReadoutSection {
  return {
    kind: 'rows',
    title: s.here,
    rows: choices.map((choice) => {
      let value: string;
      let tone: 'ok' | 'warn' | 'danger' | undefined;
      if (choice.codec === 'avc' && copyable) {
        value = s.copyAvailable;
        tone = 'ok';
      } else if (choice.available) {
        value = choice.soundLost ? s.availableSilent : s.available;
        tone = choice.soundLost ? 'warn' : 'ok';
      } else {
        value =
          choice.why === 'no-webcodecs'
            ? s.whyNoWebcodecs
            : choice.why === 'cannot-decode'
              ? s.whyCannotDecode
              : s.whyNoEncoder(choice.codec);
        tone = 'danger';
      }
      return { label: s.choiceName(choice.container, choice.codec), value, tone };
    }),
  };
}

/** What the converted file will be, before anything is written. */
export function describePlan(plan: Plan, facts: SourceFacts): Readout {
  const codec = plan.video.mode === 'encode' ? plan.video.codec : 'avc';
  const sound =
    plan.audio.mode === 'drop'
      ? null
      : plan.audio.mode === 'copy'
        ? facts.audio?.family === 'aac'
          ? s.soundAac
          : facts.audio?.family === 'opus'
            ? s.soundOpus
            : s.soundCopiedName
        : plan.audio.codec === 'aac'
          ? s.soundAac
          : s.soundOpus;
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      { label: s.output, value: s.outputValue(plan.container, codec, sound) },
      { label: s.how, value: plan.video.mode === 'copy' ? s.copied : s.reencodedValue },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  note(plan.video.mode === 'copy' ? s.lossless : s.reencodedNote);
  if (plan.audio.mode === 'copy') note(s.soundCopied);
  else if (plan.audio.mode === 'encode') note(s.soundReencoded);
  else if (plan.audio.why === 'cannot-encode') note(s.soundDropped, 'warn');
  else if (plan.audio.why === 'none') note(s.noSound);
  if (plan.notes.includes('slow-source')) note(s.notMp4);
  return { sections: [stats, ...notes] };
}
