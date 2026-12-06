import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-tag-editor',
  category: 'media',
  title: 'MP3 Tag Editor: Title, Artist, Album and Cover',
  description:
    'Edit the ID3 tags of an MP3 (title, artist, album, year, track, genre, comment and cover art) without re-encoding or touching the audio.',
  intro:
    'Fix the title a ripper got wrong, fill in the album and track numbers before a file goes into a music library, or give a podcast episode its cover art. Open an MP3 and its tags appear in a form: title, artist, album, album artist, composer, genre, year, track, disc and comment. Change any of them, replace the cover with a JPEG or PNG, or remove it, then save a new copy.\n\nOnly the tag is rewritten. The audio frames are copied byte for byte, so nothing is re-encoded and nothing is lost in quality. Lyrics, ratings, chapters and other details the form does not show are carried over, and the tool lists anything that cannot be before you save.',
  keywords: [
    'id3 editor',
    'id3 tag editor',
    'mp3 metadata editor',
    'change song title',
    'edit artist name',
    'add album art to mp3',
    'mp3 cover art',
    'music tagger',
    'podcast episode artwork',
    'track number',
    'id3v2',
  ],
  related: [
    'media/audio-to-mp3',
    'media/mp3-to-wav',
    'media/video-to-mp3',
    'media/audio-inspector',
    'media/audio-trimmer',
    'media/normalize-audio',
    'media/audio-joiner',
    'media/audio-volume',
  ],
  howItWorks: [
    'The tool reads the ID3v2 tag at the start of the file (versions 2.2, 2.3 and 2.4) and any old ID3v1 tag at its end, and checks that the audio after them really is MP3.',
    'Saving writes a fresh ID3v2.3 tag with your values, in Unicode so any script survives, followed by the original audio frames exactly as they were.',
    'Frames the form does not show are converted to ID3v2.3 and kept. The few that cannot be (compressed frames, frames tied to the old tag, anything from an ID3v2.2 tag) are listed before you save.',
    'The ID3v1 tag at the end is removed rather than left with stale values; its contents fill any field the newer tag lacks.',
  ],
  faq: [
    {
      q: 'Does editing tags change the sound?',
      a: 'No. The audio frames are copied byte for byte after the new tag, so the sound is exactly what it was. Only the file size changes, by the difference in the size of the tag.',
    },
    {
      q: 'Will lyrics, ratings and chapter marks survive?',
      a: 'Yes in almost all cases: anything in the tag that the form does not show is carried into the new tag. If something cannot be, such as a compressed frame or data from an old ID3v2.2 tag, it is named in a warning before you save.',
    },
    {
      q: 'Which picture formats can I use for the cover?',
      a: 'JPEG or PNG, up to 10 MB. A square image between 500 and 1400 pixels wide is a common choice, and keeps the file small.',
    },
    {
      q: 'Can it edit FLAC, M4A, WAV or Ogg files?',
      a: 'No. It edits MP3 files only, and says so if you open anything else. Those formats store their tags in other ways.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Up to 500 MB. Only the tag and a small part of the audio are read, so even long recordings open at once.',
    },
    {
      q: 'Is my music uploaded anywhere?',
      a: 'No. The file is read and the new copy is written by your browser, on your device.',
    },
  ],
  accepts: {
    kinds: ['audio/mpeg'],
    maxFiles: 1,
    action: 'Edit tags',
    intent: 'edit',
    relevance: 70,
    bestFor: ['audio/mpeg'],
  },
  produces: { kinds: ['audio/mpeg'] },
  limits: { maxInputBytes: 500 * 1024 * 1024 },
});
