import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/wifi-qr-code', {
  networkName: 'Network name (SSID)',
  sampleNetwork: 'Corner Café Guest',
  samplePassword: 'sunny-window-42',
  networkPlaceholder: 'The name your devices list',
  security: 'Security',
  wpa: 'WPA, WPA2 or WPA3',
  wep: 'WEP (old)',
  none: 'None (open network)',
  password: 'Password',
  passwordPlaceholder: 'Exactly as typed on the router',
  hidden: 'Hidden network',
  hiddenHelp: 'Turn on only if the network does not broadcast its name.',
  layout: 'Layout',
  card: 'Printable card',
  codeOnly: 'Code only',
  showPassword: 'Print the password on the card',
  showPasswordHelp: 'For guests whose phone cannot scan codes.',
  errorCorrection: 'Error correction',
  low: 'Low (7%)',
  medium: 'Medium (15%)',
  quartile: 'Quartile (25%)',
  high: 'High (30%)',
  imageSize: 'Code size',
  px: 'px',
  downloadSvg: 'Download code as SVG',
  cardTitle: 'Wi-Fi',
  cardNetwork: 'Network',
  cardPassword: 'Password',
  cardOpen: 'No password needed',
  cardScan: 'Point your phone camera at the code to join',
  alt: (network: string) => `QR code that joins the Wi-Fi network ${network}`,
  altEmpty: 'Empty QR code preview',
  enterNetwork: 'Enter the network name.',
  networkTooLong: (bytes: number) =>
    `A network name is at most 32 bytes; this one is ${bytes}. Accented letters and emoji take two to four bytes each.`,
  enterPassword: 'Enter the network password, or choose None for an open network.',
  wpaLength: (length: number) =>
    `A WPA password is 8 to 63 characters (or 64 hexadecimal digits); this one is ${length}.`,
  wpaAscii:
    'A WPA password can only use the letters, digits, spaces and symbols on a US keyboard. Check the password on the router.',
  wepLength:
    'A WEP key is 5 or 13 characters, or 10 or 26 hexadecimal digits. Check the key on the router.',
  privacyNote:
    'The password stays in this page: it is not put in the address bar, and nothing is sent anywhere.',
});
