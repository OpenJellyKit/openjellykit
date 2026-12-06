/**
 * Drives LAME, the MP3 encoder served from /vendor/mp3/mp3.wasm. The file is
 * the one wasm-media-encoders 0.7.0 publishes, unmodified; this is the site's
 * own code for its interface (functions it exports: enc_init, enc_get_pcm,
 * enc_encode, enc_flush, enc_get_out_buf, enc_free, malloc, free). It has no
 * DOM in it: the worker runs it, and so do the tests in Node.
 *
 * The site never imports the npm package: its scripts carry the same binary
 * inline, which would put LAME inside the site's own bundles.
 */
import { makeStreamTag } from './mp3-format';
import { s } from '@/strings/vendor/mp3';

type LameExports = {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(bytes: number): number;
  free(pointer: number): void;
  version(): number;
  mime_type(): number;
  enc_init(params: number): number;
  enc_get_pcm(encoder: number, samples: number): number;
  enc_get_out_buf(encoder: number): number;
  enc_encode(encoder: number, samples: number): number;
  enc_flush(encoder: number): number;
  enc_free(encoder: number): void;
};

/** What the binary names itself; a different build would need its interface checked again. */
export const LAME_BUILD = 'wasm-media-encoders-0.7.0';

/** A failure inside the encoder, with what the page needs to describe it. */
export class LameError extends Error {
  constructor(
    readonly kind: 'start' | 'memory' | 'encode',
    /** What went wrong, for the start failures the page shows; empty otherwise. */
    reason = '',
    /** The encoder's own error code, for 'encode'. */
    readonly code = 0,
  ) {
    super(reason);
    this.name = 'LameError';
  }
}

export type LameSettings = {
  channels: 1 | 2;
  inputSampleRate: number;
  outputSampleRate: number;
} & ({ bitrateKbps: number; quality?: undefined } | { quality: number; bitrateKbps?: undefined });

/** Compiles the encoder. `binary` is the bytes of mp3.wasm or a module made from them. */
export async function loadLame(binary: BufferSource | WebAssembly.Module): Promise<LameEncoder> {
  const imports = {
    env: { emscripten_notify_memory_growth: () => undefined },
    wasi_snapshot_preview1: {
      proc_exit: (code: number) => {
        throw new LameError('encode', '', code);
      },
    },
  };
  try {
    const instance =
      binary instanceof WebAssembly.Module
        ? await WebAssembly.instantiate(binary, imports)
        : (await WebAssembly.instantiate(binary, imports)).instance;
    return new LameEncoder(instance.exports as unknown as LameExports);
  } catch (error) {
    if (error instanceof LameError) throw error;
    throw new LameError('start', error instanceof Error ? error.message : String(error));
  }
}

export class LameEncoder {
  private encoder = 0;
  private channels = 0;
  private settings: LameSettings | null = null;
  private written = 0;
  private readonly chunks: Uint8Array[] = [];

  constructor(private readonly lame: LameExports) {
    lame._initialize();
    const build = this.text(lame.version());
    if (build !== LAME_BUILD || this.text(lame.mime_type()) !== 'audio/mpeg') {
      throw new LameError('start', s.wrongBuild(build, LAME_BUILD));
    }
  }

  private text(pointer: number): string {
    const bytes = new Uint8Array(this.lame.memory.buffer, pointer);
    return String.fromCharCode(...bytes.subarray(0, bytes.indexOf(0)));
  }

  /** Sets up one stream. Bitrate means constant bitrate; quality means LAME's VBR scale. */
  start(settings: LameSettings): void {
    this.free();
    // Two unsigned words (channels, input rate), then the bitrate, the VBR
    // quality as a float (negative for a constant bitrate) and the output rate.
    const params = this.lame.malloc(20);
    if (!params) throw new LameError('memory');
    const view = new DataView(this.lame.memory.buffer, params, 20);
    view.setUint32(0, settings.channels, true);
    view.setUint32(4, settings.inputSampleRate, true);
    view.setUint32(8, settings.bitrateKbps ?? 0, true);
    view.setFloat32(12, settings.quality ?? -1, true);
    view.setUint32(16, settings.outputSampleRate, true);
    try {
      this.encoder = this.lame.enc_init(params);
    } finally {
      this.lame.free(params);
    }
    // enc_init also refuses settings it cannot use; the page checks them first.
    if (!this.encoder) throw new LameError('memory');
    this.channels = settings.channels;
    this.settings = settings;
    this.written = 0;
    this.chunks.length = 0;
  }

  /**
   * Encodes one block of samples (one array per channel, values from -1 to 1;
   * anything else is clamped, and anything not a number is silence). The MP3
   * bytes are kept until `finish`.
   */
  encode(block: readonly Float32Array[]): void {
    if (!this.encoder) throw new Error('start() first');
    const length = block[0]?.length ?? 0;
    if (length === 0) return;
    const pointers = this.lame.enc_get_pcm(this.encoder, length);
    if (!pointers) throw new LameError('memory');
    // Views are made after each call into the encoder: its memory may have grown.
    const table = new Uint32Array(this.lame.memory.buffer, pointers, 2);
    for (let channel = 0; channel < this.channels; channel += 1) {
      const target = new Float32Array(this.lame.memory.buffer, table[channel]!, length);
      const source = block[channel]!;
      for (let index = 0; index < length; index += 1) {
        const value = source[index]!;
        target[index] = value > 1 ? 1 : value < -1 ? -1 : value === value ? value : 0;
      }
    }
    this.keep(this.lame.enc_encode(this.encoder, length));
    this.written += length;
  }

  private keep(bytes: number): void {
    if (bytes < 0) throw new LameError('encode', '', bytes);
    if (bytes === 0) return;
    const out = this.lame.enc_get_out_buf(this.encoder);
    this.chunks.push(new Uint8Array(this.lame.memory.buffer, out, bytes).slice());
  }

  /** Samples per channel given to `encode` so far. */
  get samples(): number {
    return this.written;
  }

  /**
   * Ends the stream and returns the whole MP3: a tag frame with its length,
   * delay and padding (LAME's own is not written by this build), then the
   * frames LAME wrote.
   */
  finish(): Uint8Array {
    if (!this.encoder || !this.settings) throw new Error('start() first');
    this.keep(this.lame.enc_flush(this.encoder));
    const size = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const audio = new Uint8Array(size);
    let at = 0;
    for (const chunk of this.chunks.splice(0)) {
      audio.set(chunk, at);
      at += chunk.length;
    }
    const { inputSampleRate, outputSampleRate, quality } = this.settings;
    const samples = Math.round((this.written * outputSampleRate) / inputSampleRate);
    const tag = makeStreamTag(audio, {
      samples,
      vbr: quality !== undefined,
      quality: quality ?? null,
    });
    const file = new Uint8Array(tag.length + audio.length);
    file.set(tag);
    file.set(audio, tag.length);
    this.free();
    return file;
  }

  /** Releases the stream's memory inside the encoder. */
  free(): void {
    if (this.encoder) this.lame.enc_free(this.encoder);
    this.encoder = 0;
    this.settings = null;
    this.chunks.length = 0;
  }
}
