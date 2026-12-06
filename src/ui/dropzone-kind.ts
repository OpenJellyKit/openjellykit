/** What a file picker is choosing, from the list its input accepts. Pure, so it is tested in Node. */
export type PickerNoun = 'pdf' | 'image' | 'audio' | 'video' | 'file';

const PDF_TYPES = new Set(['application/pdf', 'application/x-pdf']);
const FAMILIES = ['image', 'audio', 'video'] as const;
/** Containers that systems report for audio and for video alike: they decide nothing. */
const EITHER_FAMILY = new Set(['application/ogg']);

/**
 * "PDFs", "images", "audio files", "videos" or plain "files", from an accept list of MIME types,
 * wildcards and extensions. Only the types decide: an extension alone says too little, and a list
 * that mixes families (or is empty, meaning anything) is "files".
 */
export function pickerNoun(accept: readonly string[]): PickerNoun {
  const types = accept.filter((entry) => entry.includes('/')).map((entry) => entry.toLowerCase());
  if (types.length === 0) return 'file';
  if (types.every((type) => PDF_TYPES.has(type))) return 'pdf';
  const deciding = types.filter((type) => !EITHER_FAMILY.has(type));
  for (const family of FAMILIES) {
    if (deciding.length > 0 && deciding.every((type) => type.split('/')[0] === family)) {
      return family;
    }
  }
  return 'file';
}
