import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-metadata',
  category: 'media',
  title: 'Video Metadata Viewer',
  description:
    'See a video’s duration, resolution, frame rate, codecs, bit rate, tracks, tags and any recorded location, without uploading it.',
  intro:
    'Drop an MP4, MOV, M4V, 3GP, WebM or MKV file to see what is inside it: how long it runs, its size on screen with any rotation applied, its average frame rate and bit rate, which video and audio codecs it uses (with profile, level and the exact codec string), and every track with its language, channels and sample rate. Tags such as title, encoder and recording device are listed too, and a recorded GPS location is shown and flagged.\n\nOnly the file’s index is read, on this device, so even a file of many gigabytes is inspected in moments and never uploaded. The report can be copied as text or as JSON. Separately, this tool asks your own browser whether it can play the file.',
  keywords: [
    'mediainfo',
    'ffprobe',
    'video info',
    'video properties',
    'codec checker',
    'frame rate',
    'fps',
    'bitrate',
    'resolution',
    'mp4 info',
    'mkv info',
    'webm',
    'h264',
    'hevc',
    'video gps location',
  ],
  related: [
    'media/video-frame-extractor',
    'media/video-thumbnail-grid',
    'media/video-converter',
    'media/compress-video',
    'media/extract-audio-from-video',
    'media/audio-inspector',
    'files/file-inspector',
    'security/exif-viewer',
  ],
  howItWorks: [
    'The file is read in small slices. For MP4, MOV and 3GP the top-level boxes are stepped over until the index (the moov box) is found, even when it sits at the end; the media data itself is never read.',
    'For WebM and MKV the EBML header, segment information and track list are read, following the seek table when they are stored after the media.',
    'Frame rate and track bit rates are averages worked out from the index: frames and bytes over duration. The overall bit rate is the file size over its duration.',
    'Codec strings such as avc1.640028 are built from each track’s codec configuration, the same way browsers and WebCodecs name them.',
    'Your browser is then asked, with a muted video element that is never played, whether it can open the file. That answer is shown separately, because it depends on the browser, not the file.',
  ],
  faq: [
    {
      q: 'Why does a phone video show a different resolution than I expected?',
      a: 'Phones usually store portrait video as landscape pictures with a rotation flag. The resolution here is what you see on screen, with that rotation applied; the stored size and the rotation are listed under the video track.',
    },
    {
      q: 'Can it read AVI, MPG or OGV files?',
      a: 'It recognises AVI, MPEG program stream (.mpg) and Ogg (.ogv) files by their first bytes and says what they are, but it does not read their tracks, codecs or duration. MP4, MOV, M4V, 3GP, WebM and MKV are read in full.',
    },
    {
      q: 'Why is the duration of my screen recording “not recorded”?',
      a: 'Recordings made in a browser are written as they happen, and many recorders never go back to write the total length into the file. The file is fine; the length is simply not stored in it.',
    },
    {
      q: 'Does a video reveal where it was filmed?',
      a: 'It can. Phones often store GPS coordinates in the file. If this one does, the report says so in its first line and lists them in the overview. They are only displayed as numbers; no map service is contacted.',
    },
    {
      q: 'How large a file can I inspect?',
      a: 'Files up to 32 GB. Only the index is read, typically a few kilobytes to a few megabytes, so size makes little difference. An index larger than 64 MB is refused.',
    },
  ],
  accepts: {
    kinds: [
      'video/mp4',
      'video/quicktime',
      'video/3gpp',
      'video/webm',
      'video/x-matroska',
      'video/x-msvideo',
      'video/mpeg',
      'video/ogg',
    ],
    minFiles: 1,
    maxFiles: 1,
    action: 'Inspect video',
    intent: 'inspect',
    relevance: 40,
  },
  limits: { maxInputBytes: 32 * 1024 * 1024 * 1024 },
});
