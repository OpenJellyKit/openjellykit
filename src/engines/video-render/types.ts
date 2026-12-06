import type { AudioData as Pcm } from '@/engines/audio-buffer';
import type {
  AudioCodec,
  Container,
  Quality,
  RenderCapabilities,
  RenderNote,
  VideoCodec,
} from './plan';

/** The canvas the engine owns. Each frame starts from the state left by the last one. */
export type RenderContext = CanvasRenderingContext2D;

/**
 * Draws the picture shown at `time` seconds (frame `index`). It may be asynchronous: the engine
 * waits for it. The context's state is saved before and restored after each call.
 */
export type DrawFrame = (
  context: RenderContext,
  time: number,
  index: number,
) => void | Promise<void>;

export type RenderRequest = {
  width: number;
  height: number;
  frameRate: number;
  /** Length in seconds; rounded to whole frames. */
  seconds: number;
  draw: DrawFrame;
  /** The sound track, already fitted to the length (see `fitSoundtrack`), or null. */
  sound?: Pcm | null;
  container: Container;
  /** How much picture to keep: `videoBitrate` turns it into bits a second. */
  quality?: Quality;
  /** Bits a second for the picture; overrides `quality`. */
  videoBitrate?: number;
  /** The person agreed to a video without sound where the sound cannot be encoded. */
  allowSilent?: boolean;
  /** Longest video, in seconds, the tool allows (at most `MAX_SECONDS`). */
  maxSeconds?: number;
  /** The file is refused once it grows past this many bytes. Default `MAX_OUTPUT_BYTES`. */
  maxBytes?: number;
  /** Asked of the browser when left out. */
  capabilities?: RenderCapabilities;
  signal?: AbortSignal;
  /** 0 to 1, by frames drawn (or seconds recorded). */
  onProgress?: (fraction: number) => void;
  /** Called once the method is chosen, before any frame is drawn: a tool says what happens. */
  onStart?: (start: { method: 'encode' | 'record'; seconds: number; notes: RenderNote[] }) => void;
};

/** Facts about the file written; a tool turns `notes` into words. */
export type RenderReport = {
  method: 'encode' | 'record';
  container: Container;
  mimeType: string;
  extension: string;
  /** Null for a recording: the recorder chose. */
  videoCodec: VideoCodec | null;
  audioCodec: AudioCodec | null;
  /** The recording has sound (always known, even where the codec is not). */
  sound: boolean;
  width: number;
  height: number;
  frameRate: number;
  frames: number;
  seconds: number;
  bytes: number;
  notes: RenderNote[];
};

export type RenderResult = { blob: Blob; report: RenderReport };
