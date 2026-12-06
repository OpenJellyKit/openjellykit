/**
 * Things people search for that the site does not do yet.
 *
 * When a search asks for one of these, the results start with one honest row:
 * "Not here yet: PDF to Word", which opens the closest tool there is. Delete an
 * entry when its tool ships: a test fails while an entry names a tool, or a
 * tool title, that exists. Pure data, loaded with the search engine.
 *
 * An entry shows when the query
 *   - asks for one of its `convert` pairs ("mp4 to mp3" asks for video to mp3;
 *     each end is a file extension or a family word such as "video" or "word"),
 *   - contains one of its `phrases`, word for word, or
 *   - holds every word of one of its `words` sets and nothing else but generic
 *     words such as "image", "file" or "convert".
 */
export type NotYetEntry = {
  /** Stable and unique; the phrase table names entries by it. */
  key: string;
  /** What people ask for, as the row names it: "Not here yet: PDF to Word". */
  title: string;
  /** The planned tool (`category/slug`) that will do this, when the plan has one. */
  planned?: string;
  convert?: readonly (readonly [from: string, to: string])[];
  phrases?: readonly string[];
  words?: readonly (readonly string[])[];
  /** Where to go instead: a tool id, or a category id when no tool comes close. */
  closest: string;
};

export const notYetEntries: readonly NotYetEntry[] = [
  {
    key: 'edit-pdf',
    title: 'Edit a PDF',
    planned: 'pdf/pdf-editor',
    words: [
      ['edit', 'pdf'],
      ['pdf', 'editor'],
      ['annotate', 'pdf'],
      ['write', 'pdf'],
    ],
    closest: 'pdf/watermark-pdf',
  },
  {
    key: 'compare-pdfs',
    title: 'Compare two PDFs',
    planned: 'pdf/compare-pdfs',
    words: [
      ['compare', 'pdf'],
      ['pdf', 'diff'],
    ],
    closest: 'text/text-diff',
  },
  {
    key: 'crop-image',
    title: 'Free-form image cropping',
    planned: 'image/image-cropper',
    words: [['crop'], ['cropper']],
    closest: 'image/batch-crop-to-ratio',
  },
  {
    key: 'ai-background',
    title: 'AI background removal',
    planned: 'image/ai-background-remover',
    words: [
      ['remove', 'background'],
      ['background', 'remover'],
      ['remove', 'bg'],
      ['erase', 'background'],
      ['background', 'eraser'],
      ['transparent', 'background'],
    ],
    closest: 'image/remove-solid-background',
  },
  {
    key: 'image-upscaler',
    title: 'Upscale an image',
    planned: 'image/image-upscaler',
    words: [['upscale'], ['upscaler'], ['enhance'], ['increase', 'resolution']],
    closest: 'image/image-resizer',
  },
  {
    key: 'image-to-svg',
    title: 'Trace an image to SVG',
    planned: 'image/image-to-svg-tracer',
    convert: [
      ['png', 'svg'],
      ['jpg', 'svg'],
    ],
    words: [['vectorize'], ['vectorise'], ['trace', 'image']],
    closest: 'image',
  },
  {
    key: 'merge-videos',
    title: 'Join videos',
    planned: 'media/video-merger',
    words: [
      ['merge', 'video'],
      ['join', 'video'],
      ['combine', 'video'],
    ],
    closest: 'media',
  },
  {
    key: 'speech-to-text',
    title: 'Speech to text',
    planned: 'media/speech-to-text',
    phrases: ['speech to text', 'voice to text', 'audio to text'],
    words: [['transcribe'], ['transcription'], ['dictation']],
    closest: 'media/voice-recorder',
  },
  {
    key: 'spell-checker',
    title: 'Spell checking',
    planned: 'text/spell-checker',
    words: [
      ['spell', 'check'],
      ['spell', 'checker'],
      ['spellcheck'],
      ['spelling'],
      ['grammar'],
      ['proofread'],
    ],
    closest: 'text/text-analyzer',
  },
];
