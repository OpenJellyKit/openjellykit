import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'app-icon-generator',
  category: 'image',
  title: 'App Icon Generator',
  description:
    'Make every iOS and Android launcher icon size, adaptive icon layers and a Contents.json from one image, as a ready-to-use ZIP.',
  intro:
    'Start from one square image, ideally 1024 × 1024 pixels, and get a ZIP holding every app icon a mobile project needs. The iOS folder is a complete AppIcon.appiconset, with all iPhone, iPad and App Store sizes and the Contents.json that Xcode reads. The Android folder holds launcher icons for every screen density, round icons, adaptive icon foreground layers with their XML, a background color resource and the 512-pixel Play Store icon.\n\nChoose the background color, padding and how a non-square picture fits. iOS icons are always flattened onto the background, because the App Store refuses transparent icons.',
  keywords: [
    'appiconset',
    'contents.json',
    'ios icon sizes',
    'android launcher icon',
    'mipmap',
    'adaptive icon',
    'xcode icon',
    'play store icon',
    'favicon',
    'icon resizer',
  ],
  related: [
    'image/image-resizer',
    'image/image-converter',
    'image/image-compressor',
    'image/browser-mockup',
    'image/phone-mockup',
    'social/profile-picture-maker',
  ],
  howItWorks: [
    'Your image is decoded by the browser, placed on a square with the padding and fit you chose, then drawn once at the largest size needed.',
    'Each smaller icon is made from that master by halving step by step, which keeps small icons sharp instead of jagged.',
    'iOS icons and Android legacy icons are filled with the background color; adaptive foreground layers stay transparent, with the picture inside the 72 dp area a launcher shows.',
    'The PNG files, Contents.json and Android XML are packed into one ZIP on your device. Nothing is uploaded.',
  ],
  faq: [
    {
      q: 'Which iOS sizes are included?',
      a: 'The full classic set: iPhone 20, 29, 40 and 60 points at 2x and 3x, iPad 20, 29, 40 and 76 points at 1x and 2x, the 83.5-point iPad Pro icon and the 1024-pixel App Store icon. Current Xcode versions accept this set as it is.',
    },
    {
      q: 'How do I use the Android files?',
      a: 'Copy the contents of the android/res folder into app/src/main/res of your project, replacing the existing mipmap files. The adaptive icon XML points to the foreground layer and the ic_launcher_background color.',
    },
    {
      q: 'Why does my logo look cut off on some Android phones?',
      a: 'Adaptive icons are masked to a circle, squircle or other shape chosen by the launcher. Add some padding so the important part of your picture stays well inside the middle of the icon.',
    },
    {
      q: 'What image should I start from?',
      a: 'A square PNG or SVG of at least 1024 × 1024 pixels. Smaller pictures work, but the large icons are then enlarged and look soft. An SVG is drawn at the size it declares, so give it a large width and height. Files up to 50 MB are accepted.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    maxFiles: 1,
    action: 'Make app icons',
    intent: 'create',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['application/zip'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 20 * 1024 * 1024 },
});
