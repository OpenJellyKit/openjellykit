import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/browser-mockup', {
  chooseScreenshot: 'Choose a screenshot',
  screenshotHint:
    'Until you choose one, a sample page is shown. Your screenshot never leaves your device.',
  frame: 'Frame',
  frameBrowser: 'Browser window',
  frameMac: 'Mac window',
  frameWindows: 'Windows window',
  framePhone: 'Phone',
  frameLaptop: 'Laptop',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  address: 'Address',
  addressPlaceholder: 'example.com',
  defaultAddress: 'example.com',
  title: 'Window title',
  titlePlaceholder: 'Untitled',
  bodyColor: 'Body color',
  tilt: 'Lid tilt',
  tiltHelp: 'Leans the screen back in perspective. 0 shows it face on.',
  shadow: 'Shadow',
  padding: 'Padding',
  paddingHelp: 'Space around the frame, as a share of its width.',
  transparent: 'Transparent background',
  background: 'Background',
  altBrowser: (address: string) =>
    address ? `Screenshot in a browser window at ${address}` : 'Screenshot in a browser window',
  altMac: (title: string) =>
    title ? `Screenshot in a Mac-style window titled ${title}` : 'Screenshot in a Mac-style window',
  altWindows: (title: string) =>
    title
      ? `Screenshot in a Windows-style window titled ${title}`
      : 'Screenshot in a Windows-style window',
  altPhone: 'Screenshot on a phone',
  altLaptop: 'Screenshot on a laptop',
});
