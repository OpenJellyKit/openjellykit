import type { Pixels } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import { exposeWorker, transfer } from '@/lib/worker';
import { applyLut, lookLut, parseCube, type LookName, type Lut, type LutMeta } from './logic';

const MAX_CACHED_LUTS = 8;
const cache = new Map<string, Lut>();
let nextId = 0;

function metaOf(lut: Lut): LutMeta {
  return { title: lut.title, size1d: lut.size1d, size3d: lut.size3d };
}

function store(id: string, lut: Lut): CachedLut {
  if (cache.has(id)) cache.delete(id);
  else if (cache.size >= MAX_CACHED_LUTS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(id, lut);
  return { id, ...metaOf(lut) };
}

export type CachedLut = LutMeta & { id: string };

export type ApplyResult = { hit: boolean; pixels: Pixels };

const api = {
  inspect(text: string): LutMeta {
    return metaOf(parseCube(text));
  },
  prepareCube(text: string): CachedLut {
    const lut = parseCube(text);
    // Only one custom .cube is active per run; evict previous cubes so large 3D tables do not pile up.
    for (const key of cache.keys()) {
      if (key.startsWith('cube:')) cache.delete(key);
    }
    nextId += 1;
    return store(code`cube:${nextId}`, lut);
  },
  prepareLook(name: LookName): CachedLut {
    const id = code`look:${name}`;
    const existing = cache.get(id);
    if (existing) return store(id, existing);
    return store(id, lookLut(name));
  },
  apply(
    pixels: Pixels,
    id: string,
    intensity: number,
    progress?: (fraction: number) => void,
  ): ApplyResult {
    const lut = cache.get(id);
    if (!lut) {
      // Worker restarted and lost cached LUT; return pixels intact so caller can re-prepare.
      return transfer({ hit: false, pixels }, [pixels.data.buffer]);
    }
    cache.delete(id);
    cache.set(id, lut);
    const out = applyLut(pixels, lut, intensity, progress);
    return transfer({ hit: true, pixels: out }, [out.data.buffer]);
  },
};

export type LutWorkerApi = typeof api;

exposeWorker(api);
