import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'short-video-safe-zones',
  category: 'social',
  title: 'Short Video Safe Zones',
  description:
    'See where TikTok, Instagram Reels and YouTube Shorts cover a vertical video with buttons and captions, on your own frame or clip.',
  intro:
    'Short-video apps put their own interface on top of your video: a top bar, a column of like, comment and share buttons on the right, and the caption, name and sound line at the bottom. Text or a face that lands there is hidden. Add a still or the video itself, and this tool places it on a 9:16 phone screen, shades the covered parts and outlines the area that stays clear.\n\nChoose one app or all three at once, pick any moment of a video with the slider, and read off where the clear area starts and ends in your own frame’s pixels. A frame that is not 9:16 can be checked both ways it might be shown: whole, with bars, or filling the screen with its edges cut off. Download the marked-up frame as a PNG to share with whoever edits the video.',
  keywords: [
    'tiktok safe zone',
    'reels safe area',
    'shorts overlay',
    'vertical video template',
    'caption placement',
    'text placement',
    'ui overlay',
    '9:16 guide',
    'tiktok buttons',
    'video frame check',
  ],
  related: [
    'social/social-image-maker',
    'social/social-image-size-guide',
    'social/youtube-thumbnail-image',
    'social/caption-formatter',
  ],
  howItWorks: [
    'Your frame is drawn onto a 1080 × 1920 canvas, the screen size these apps are laid out for, either whole or filling the screen, as you choose.',
    'Each app’s interface is modelled as four bands: a top bar, the caption area at the bottom, the button column on the right and a narrow margin on the left. “All three” uses the widest band of the three apps on each side.',
    'The outlined area is then mapped back onto your frame, rounded inwards to whole pixels, so the figures in the readout are positions in your own image.',
    'A video is opened by the browser’s own player, which seeks to the moment you pick. The file is read on this device and is not uploaded.',
  ],
  faq: [
    {
      q: 'How exact are the zones?',
      a: 'They are approximations measured from typical phone layouts, on the generous side. Each app changes its interface from time to time, and a long caption, a sponsored label or a different phone can reach further. Use the outline as a margin to stay inside, not as a precise boundary.',
    },
    {
      q: 'Which videos can I open?',
      a: 'Any video your browser can play. MP4 files with H.264 video open everywhere. WebM opens in most browsers, and HEVC MOV files from iPhones mostly only in Safari. If a video will not open, take a screenshot of the frame and add that instead.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files can be up to 1 GB, and a frame can be up to 16,384 pixels on its longest side. A still must also fit in what this browser can hold in memory, about 100 megapixels on a computer and about 16 on an iPhone or iPad; a larger one is refused with a message saying so. A video is not loaded into memory all at once: the player only reads the part it needs to show the frame you picked.',
    },
    {
      q: 'Why does my frame show black bars?',
      a: 'Your frame is not 9:16, and “Whole frame” is selected, so it is shown complete with bars around it. Switch to “Fill screen” to see it cropped to the phone screen instead, which is how most apps show a frame that is close to 9:16.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'video/*'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Check safe zones',
    intent: 'inspect',
    relevance: 15,
    boostWhen: ['portrait'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024 },
});
