import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/exif-remover', {
  keepOrientation: 'Keep rotation',
  keepOrientationHelp:
    'Keeps only the one EXIF field that says which way up the photo goes, so it does not appear sideways.',
  keepColorProfile: 'Keep colour profile',
  keepColorProfileHelp:
    'Colour profiles hold no personal details; removing one can make colours look duller.',
  actionLabel: 'Remove metadata',
  dropTitle: 'Drop photos to clean',
  dropHint: 'JPEG, PNG and WebP, as many as you like. The pictures are not re-encoded.',
  clean: 'No metadata found',
  found: (list: string) => `Contains ${list}`,
  listJoin: ', ',
  kindExif: 'EXIF',
  kindXmp: 'XMP',
  kindIptc: 'IPTC',
  kindComment: 'comment',
  kindText: 'text notes',
  kindTime: 'timestamp',
  kindThumbnail: 'preview image',
  kindTrailer: 'trailing data',
  kindOther: 'app data',
  kindColor: 'colour profile',
});
