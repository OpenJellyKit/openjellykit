import { describe, expect, it } from 'vitest';
import { synonymGroups } from '@/content/synonyms';
import { createSearcher, type SearchDoc } from '@/lib/search';
import { toolId } from '@/lib/tool';
import { allTools } from './registry';

/*
 * Phrasings people really typed into the home search that found the wrong tool
 * or nothing, and that a keyword in the right meta.ts fixes. The matcher itself
 * (filler words, "2" for "to", popularity) is tested in src/lib/search.test.ts.
 */
const docs: SearchDoc[] = allTools.map((tool) => ({
  id: toolId(tool),
  title: tool.title,
  description: tool.description,
  keywords: [...tool.keywords],
}));
const search = createSearcher(docs, synonymGroups);

const PHRASES: [query: string, expected: string][] = [
  ['how many words', 'text/word-counter'],
  ['number of words', 'text/word-counter'],
  ['mp4 to mp3', 'media/video-to-mp3'],
  ['video to mp3', 'media/video-to-mp3'],
  ['audio to mp3', 'media/audio-to-mp3'],
  ['wav to mp3', 'media/wav-to-mp3'],
  ['m4a to mp3', 'media/m4a-to-mp3'],
  ['sign pdf', 'pdf/sign-pdf'],
  ['esign pdf', 'pdf/sign-pdf'],
  ['add signature to pdf', 'pdf/sign-pdf'],
  ['redact pdf', 'pdf/redact-pdf'],
  ['black out text in pdf', 'pdf/redact-pdf'],
  ['crop image', 'image/image-cropper'],
  ['crop photo', 'image/image-cropper'],
  ['image cropper', 'image/image-cropper'],
  ['crop multiple images', 'image/batch-crop-to-ratio'],
  ['compare pdf', 'pdf/compare-pdfs'],
  ['compare pdfs', 'pdf/compare-pdfs'],
  ['compare two pdfs', 'pdf/compare-pdfs'],
  ['pdf diff', 'pdf/compare-pdfs'],
  ['diff two pdfs', 'pdf/compare-pdfs'],
  ['png to svg', 'image/image-to-svg-tracer'],
  ['jpg to svg', 'image/image-to-svg-tracer'],
  ['jpeg to svg', 'image/image-to-svg-tracer'],
  ['vectorize image', 'image/image-to-svg-tracer'],
  ['vectorize', 'image/image-to-svg-tracer'],
  ['trace image to svg', 'image/image-to-svg-tracer'],
  ['trace image', 'image/image-to-svg-tracer'],
  ['image to svg', 'image/image-to-svg-tracer'],
  ['convert logo to svg', 'image/image-to-svg-tracer'],
  ['raster to vector', 'image/image-to-svg-tracer'],
  ['merge videos', 'media/video-merger'],
  ['join videos', 'media/video-merger'],
  ['combine videos', 'media/video-merger'],
  ['video merger', 'media/video-merger'],
  ['video joiner', 'media/video-merger'],
  ['join mp4', 'media/video-merger'],
  ['merge mp4 files', 'media/video-merger'],
  ['concatenate videos', 'media/video-merger'],
  ['stitch clips together', 'media/video-merger'],
  ['put videos together', 'media/video-merger'],
  ['svg to jpg', 'design/svg-to-jpg'],
  ['svg to jpeg', 'design/svg-to-jpg'],
  ['svg to webp', 'design/svg-to-webp'],
  ['webm to mp4', 'media/webm-to-mp4'],
  ['mp4 to webm', 'media/mp4-to-webm'],
  ['flac to mp3', 'media/flac-to-mp3'],
  ['ogg to mp3', 'media/ogg-to-mp3'],
  ['token counter', 'code/ai-token-counter'],
  ['llm token counter', 'code/ai-token-counter'],
  ['ai token counter', 'code/ai-token-counter'],
  ['prompt token counter', 'code/ai-token-counter'],
  ['bpe tokenizer', 'code/ai-token-counter'],
  ['gpx to geojson', 'data/gpx-kml-geojson-converter'],
  ['kml to geojson', 'data/gpx-kml-geojson-converter'],
  ['geojson to gpx', 'data/gpx-kml-geojson-converter'],
  ['geojson to kml', 'data/gpx-kml-geojson-converter'],
  ['gpx to kml', 'data/gpx-kml-geojson-converter'],
  ['kml to gpx', 'data/gpx-kml-geojson-converter'],
  ['ics viewer', 'files/ics-calendar-tool'],
  ['open ics file', 'files/ics-calendar-tool'],
  ['ics to csv', 'files/ics-calendar-tool'],
  ['create ics file', 'files/ics-calendar-tool'],
  ['text encoding converter', 'files/text-encoding-converter'],
  ['mojibake fixer', 'files/text-encoding-converter'],
  ['windows-1252 to utf-8', 'files/text-encoding-converter'],
  ['fix garbled text', 'files/text-encoding-converter'],
  ['cash flow forecast', 'business/cash-flow-forecast'],
  ['runway calculator', 'business/cash-flow-forecast'],
  ['burn rate calculator', 'business/cash-flow-forecast'],
  ['cash flow projection', 'business/cash-flow-forecast'],
  ['svg path editor', 'design/svg-path-editor'],
  ['svg path visualizer', 'design/svg-path-editor'],
  ['svg path converter', 'design/svg-path-editor'],
  ['bezier curve editor', 'design/svg-path-editor'],
];

describe('search phrases fixed by keywords', () => {
  it.each(PHRASES)('"%s" finds %s first', (query, expected) => {
    expect(search(query, 3)[0]?.doc.id).toBe(expected);
  });

  it('documents both WAV and MP3 output on extract-audio-from-video', () => {
    const tool = allTools.find((entry) => toolId(entry) === 'media/extract-audio-from-video');
    const faq = tool?.faq.map((item) => item.a).join(' ') ?? '';
    expect(faq).toContain('Pick MP3 under Save as');
    expect(faq).toContain('WAV 16-bit stays the default');
  });
});
