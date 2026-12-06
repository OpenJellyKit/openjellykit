/** Path, name, accept-list, Blob and DataTransfer helpers (no canvas or string-table imports). */

/** A file a tool produced, ready to download. */
export type OutputFile = { name: string; blob: Blob };

/** "photo.final.JPG" -> "jpg". Empty string when there is no extension. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

/** "photo.final.JPG" -> "photo.final". */
export function baseName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** replaceExtension('scan.PNG', 'webp') -> "scan.webp". */
export function replaceExtension(name: string, extension: string): string {
  return `${baseName(name)}.${extension.replace(/^\./, '')}`;
}

/** withSuffix('scan.png', '-small') -> "scan-small.png". */
export function withSuffix(name: string, suffix: string): string {
  const extension = extensionOf(name);
  return extension ? `${baseName(name)}${suffix}.${extension}` : `${name}${suffix}`;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  zip: 'application/zip',
  json: 'application/json',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  xml: 'application/xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

/** Best-guess MIME type from a file name. Unknown extensions are octet-stream. */
export function mimeFromName(name: string): string {
  return MIME_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream';
}

/** The last segment of a path: "photos/2026/a.png" -> "a.png". */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/**
 * Makes names unique within a batch: a.png, a (2).png, a (3).png. Names are
 * compared without case, and a generated name never takes one that is already
 * in the batch, so a zip built from the result keeps every file.
 */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  const taken = new Set<string>();
  return names.map((name) => {
    const key = name.toLowerCase();
    let count = (seen.get(key) ?? 0) + 1;
    let candidate = name;
    if (count > 1 || taken.has(key)) {
      count = Math.max(count, 2);
      candidate = withSuffix(name, ` (${count})`);
      while (taken.has(candidate.toLowerCase())) {
        count += 1;
        candidate = withSuffix(name, ` (${count})`);
      }
    }
    seen.set(key, count);
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

/**
 * Whether a file satisfies an accept list of MIME types ("image/png"),
 * wildcards ("image/*") and extensions (".pdf"). An empty list accepts all.
 */
export function matchesAccept(
  file: { name: string; type: string },
  accept: readonly string[],
): boolean {
  if (accept.length === 0) return true;
  const type = file.type.toLowerCase();
  const extension = `.${extensionOf(file.name)}`;
  return accept.some((rule) => {
    const item = rule.trim().toLowerCase();
    if (!item) return false;
    if (item.startsWith('.')) return item === extension;
    if (item.endsWith('/*')) return type.startsWith(item.slice(0, -1));
    return type === item;
  });
}

export async function readText(file: Blob): Promise<string> {
  return await file.text();
}

export async function readBytes(file: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await file.arrayBuffer());
}

/** Wraps bytes as a Blob without copying when possible. */
export function bytesToBlob(bytes: Uint8Array, type = 'application/octet-stream'): Blob {
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
}

/** Files carried by a paste or drop event, in order. */
export function filesFromDataTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  if (data.files && data.files.length > 0) return [...data.files];
  const files: File[] = [];
  for (const item of data.items ?? []) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files;
}
