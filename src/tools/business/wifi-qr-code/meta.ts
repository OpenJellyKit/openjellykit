import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'wifi-qr-code',
  category: 'business',
  title: 'Wi-Fi QR Code Generator',
  description:
    'Turn a network name and password into a QR code that phones scan to join, with a printable card for guests.',
  intro:
    'Type the network name, choose the security type and enter the password, and this tool draws a QR code that the camera app on current iPhones and Android phones offers to join. Put it on a printable card with the network name (and, if you like, the password) for a café table, an office lobby or a holiday rental.\n\nThe password is checked against what the security type allows before anything is drawn, so a typo that no router would accept is caught here rather than by a guest. It is never put in the page address, and nothing is sent anywhere.',
  keywords: [
    'wifi password qr',
    'guest wifi card',
    'join network qr',
    'ssid qr',
    'wireless network',
    'wpa2',
    'wpa3',
    'printable wifi sign',
    'share wifi',
  ],
  related: [
    'social/qr-code-generator',
    'business/vcard-qr-code',
    'business/qr-code-scanner',
    'business/barcode-generator',
  ],
  howItWorks: [
    'The details are written in the WIFI: text format that phone cameras recognise, with semicolons, commas, colons, quotes and backslashes escaped so they cannot break the code.',
    'Choose WPA for WPA, WPA2 and WPA3 networks alike; phones work out the exact version when they connect.',
    'The printable card is 1000 × 1400 pixels (4 × 5.6 inches at 250 dpi). Long names and passwords shrink, then wrap, to stay on the card.',
    'Download the card or the bare code as PNG or JPEG, or the code as SVG for a sign maker.',
  ],
  faq: [
    {
      q: 'Which phones can join from the code?',
      a: 'The camera apps on iPhones (iOS 11 and later) and on most Android phones (Android 10 and later) recognise Wi-Fi codes. Older phones may need a scanner app. Scan the code once yourself before printing it.',
    },
    {
      q: 'Why does it refuse my password?',
      a: 'WPA passwords are 8 to 63 characters from a US keyboard, or exactly 64 hexadecimal digits; WEP keys are 5 or 13 characters, or 10 or 26 hex digits. A password outside those rules could not be the real one, so check what the router or its sticker says.',
    },
    {
      q: 'Is my password stored or sent anywhere?',
      a: 'No. It is used to draw the code in this page and is not saved, put in the address bar or sent to a server. Anyone who can see the printed code can join the network, which is the point; print the password on the card only if you are happy for it to be read.',
    },
    {
      q: 'What does the hidden network option do?',
      a: 'It tells the phone to look for a network that does not broadcast its name. Leave it off for ordinary networks: turning it on for a visible network can make some phones slower to connect.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg', 'image/svg+xml'] },
});
