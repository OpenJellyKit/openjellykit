/**
 * Media types and the extensions files of each type are saved with, the
 * usual extension first. One line per type: "type ext ext …". Compiled for
 * this tool from the IANA media type registry and common practice.
 */
const TABLE = `
application/epub+zip epub
application/gzip gz tgz
application/java-archive jar war ear
application/json json map
application/ld+json jsonld
application/manifest+json webmanifest
application/msword doc dot
application/octet-stream bin exe dll so iso img dmg
application/ogg ogx
application/pdf pdf
application/pgp-signature sig asc
application/pkcs7-mime p7m p7c
application/pkcs8 p8
application/pkix-cert cer
application/postscript ps eps ai
application/rtf rtf
application/sql sql
application/vnd.amazon.ebook azw
application/vnd.android.package-archive apk
application/vnd.apple.installer+xml mpkg
application/vnd.apple.mpegurl m3u8
application/vnd.google-earth.kml+xml kml
application/vnd.google-earth.kmz kmz
application/vnd.debian.binary-package deb
application/vnd.microsoft.portable-executable exe dll efi
application/vnd.ms-excel xls xlt xla
application/vnd.ms-excel.sheet.macroenabled.12 xlsm
application/vnd.ms-fontobject eot
application/vnd.ms-outlook msg
application/vnd.ms-powerpoint ppt pot pps
application/vnd.ms-project mpp
application/vnd.oasis.opendocument.graphics odg
application/vnd.oasis.opendocument.presentation odp
application/vnd.oasis.opendocument.spreadsheet ods
application/vnd.oasis.opendocument.text odt
application/vnd.openxmlformats-officedocument.presentationml.presentation pptx
application/vnd.openxmlformats-officedocument.presentationml.slideshow ppsx
application/vnd.openxmlformats-officedocument.spreadsheetml.sheet xlsx
application/vnd.openxmlformats-officedocument.spreadsheetml.template xltx
application/vnd.openxmlformats-officedocument.wordprocessingml.document docx
application/vnd.openxmlformats-officedocument.wordprocessingml.template dotx
application/vnd.rar rar
application/vnd.sqlite3 sqlite sqlite3 db
application/vnd.visio vsd
application/vnd.ms-cab-compressed cab
application/vnd.tcpdump.pcap pcap cap
application/wasm wasm
application/x-7z-compressed 7z
application/x-apple-diskimage dmg
application/x-bittorrent torrent
application/x-bzip2 bz2
application/x-cpio cpio
application/x-httpd-php php
application/x-iso9660-image iso
application/x-msdownload exe dll msi
application/x-ndjson ndjson jsonl
application/x-sh sh
application/x-shockwave-flash swf
application/x-tar tar
application/x-x509-ca-cert crt der
application/x-xz xz
application/x-lz4 lz4
application/x-pem-file pem
application/x-pkcs12 p12 pfx
application/x-subrip srt
application/xhtml+xml xhtml xht
application/xml xml xsl xsd
application/yaml yaml yml
application/zip zip
application/zstd zst
audio/aac aac
audio/aiff aif aiff aifc
audio/amr amr
audio/flac flac
audio/midi mid midi kar
audio/mp4 m4a m4b mp4a
audio/mpeg mp3 mpga mp2
audio/ogg oga ogg opus spx
audio/opus opus
audio/wav wav
audio/webm weba
audio/x-ms-wma wma
font/collection ttc
font/otf otf
font/ttf ttf
font/woff woff
font/woff2 woff2
image/apng apng
image/avif avif
image/bmp bmp dib
image/gif gif
image/heic heic
image/heif heif
image/jp2 jp2 j2k
image/jpeg jpg jpeg jpe jfif
image/jxl jxl
image/png png
image/svg+xml svg svgz
image/tiff tif tiff
image/vnd.adobe.photoshop psd
image/vnd.microsoft.icon ico
image/webp webp
image/x-icon ico cur
image/x-canon-cr2 cr2
image/x-nikon-nef nef
image/x-adobe-dng dng
message/rfc822 eml mht mhtml
model/gltf+json gltf
model/gltf-binary glb
model/obj obj
model/stl stl
model/3mf 3mf
text/calendar ics ifb
text/css css
text/csv csv
text/html html htm shtml
text/javascript js mjs cjs
text/markdown md markdown
text/plain txt text log conf ini cfg
text/tab-separated-values tsv tab
text/troff t tr roff man
text/uri-list uri uris
text/vcard vcf vcard
text/vtt vtt
text/x-c c h
text/x-c++src cpp cc cxx hpp
text/x-java-source java
text/x-python py
text/x-typescript ts
text/xml xml
video/3gpp 3gp
video/3gpp2 3g2
video/mp2t ts m2ts mts
video/mp4 mp4 m4v mp4v
video/mpeg mpeg mpg mpe m1v m2v
video/ogg ogv
video/quicktime mov qt
video/webm webm
video/x-flv flv
video/x-m4v m4v
video/x-matroska mkv mk3d mks
video/x-ms-wmv wmv
video/x-msvideo avi
`;

/** Unregistered or outdated names seen in the wild, and the type to use instead. */
export const ALIASES: Readonly<Record<string, string>> = {
  'application/javascript': 'text/javascript',
  'application/x-javascript': 'text/javascript',
  'text/x-javascript': 'text/javascript',
  'application/x-json': 'application/json',
  'text/json': 'application/json',
  'application/x-pdf': 'application/pdf',
  'application/x-zip-compressed': 'application/zip',
  'application/x-zip': 'application/zip',
  'application/x-gzip': 'application/gzip',
  'application/x-rar-compressed': 'application/vnd.rar',
  'application/x-yaml': 'application/yaml',
  'text/yaml': 'application/yaml',
  'text/x-yaml': 'application/yaml',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg',
  'audio/mpeg3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'audio/x-flac': 'audio/flac',
  'audio/x-aiff': 'audio/aiff',
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'image/x-ms-bmp': 'image/bmp',
  'image/svg': 'image/svg+xml',
  'image/x-tiff': 'image/tiff',
  'font/x-woff': 'font/woff',
  'application/font-woff': 'font/woff',
  'application/x-font-woff': 'font/woff',
  'application/x-font-ttf': 'font/ttf',
  'application/x-font-otf': 'font/otf',
  'text/x-markdown': 'text/markdown',
  'text/x-csv': 'text/csv',
  'application/csv': 'text/csv',
  'video/x-mp4': 'video/mp4',
  'video/avi': 'video/x-msvideo',
};

export type MimeIndex = {
  /** Every type in the table, in table order. */
  types: string[];
  extsByType: Map<string, string[]>;
  /** Types for each extension, the most usual one first. */
  typesByExt: Map<string, string[]>;
};

/** Types listed second or later for an extension they share, where the first is less apt. */
const PREFERRED: Readonly<Record<string, string>> = {
  exe: 'application/vnd.microsoft.portable-executable',
  dll: 'application/vnd.microsoft.portable-executable',
  ico: 'image/vnd.microsoft.icon',
  xml: 'application/xml',
  ts: 'video/mp2t',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  m4v: 'video/mp4',
  iso: 'application/x-iso9660-image',
  dmg: 'application/x-apple-diskimage',
  msi: 'application/x-msdownload',
};

let index: MimeIndex | null = null;

export function mimeIndex(): MimeIndex {
  if (index) return index;
  const types: string[] = [];
  const extsByType = new Map<string, string[]>();
  const typesByExt = new Map<string, string[]>();
  for (const line of TABLE.split('\n')) {
    const [type, ...exts] = line.trim().split(/\s+/);
    if (!type) continue;
    types.push(type);
    extsByType.set(type, exts);
    for (const ext of exts) {
      const list = typesByExt.get(ext) ?? [];
      list.push(type);
      typesByExt.set(ext, list);
    }
  }
  for (const [ext, preferred] of Object.entries(PREFERRED)) {
    const list = typesByExt.get(ext);
    if (list?.includes(preferred)) {
      typesByExt.set(ext, [preferred, ...list.filter((type) => type !== preferred)]);
    }
  }
  index = { types, extsByType, typesByExt };
  return index;
}
