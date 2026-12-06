import { code } from '@/lib/strings';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type PlatformId = Exclude<Options['platform'], 'all'>;
export type UseId = Exclude<Options['use'], 'all'>;
export type Rect = { x: number; y: number; width: number; height: number };

export type SizeId =
  | 'ig-square'
  | 'ig-portrait'
  | 'ig-grid'
  | 'ig-landscape'
  | 'ig-story'
  | 'ig-reel'
  | 'ig-profile'
  | 'fb-feed'
  | 'fb-link'
  | 'fb-story'
  | 'fb-cover'
  | 'fb-profile'
  | 'x-post'
  | 'x-card'
  | 'x-header'
  | 'x-profile'
  | 'li-square'
  | 'li-landscape'
  | 'li-banner'
  | 'li-company'
  | 'li-profile'
  | 'yt-thumb'
  | 'yt-video'
  | 'yt-short'
  | 'yt-banner'
  | 'yt-profile'
  | 'tt-video'
  | 'tt-profile'
  | 'pin-standard'
  | 'pin-video';

type TipKey =
  | 'tipSquare'
  | 'tipFeedMost'
  | 'tipGrid'
  | 'tipLandscape'
  | 'tipStory'
  | 'tipReel'
  | 'tipCircle'
  | 'tipLink'
  | 'tipCover'
  | 'tipXPost'
  | 'tipXHeader'
  | 'tipLiBanner'
  | 'tipLiCompany'
  | 'tipThumb'
  | 'tipVideo'
  | 'tipShort'
  | 'tipYtBanner'
  | 'tipTikTok'
  | 'tipPin';

export type SizeEntry = {
  id: SizeId;
  platform: PlatformId;
  use: UseId;
  width: number;
  height: number;
  ratio: string;
  tip: TipKey;
  /** The part every device shows, where the platform documents one. */
  safe?: Rect;
  /** Shown cropped to a circle. */
  circle?: boolean;
};

const STORY_SAFE: Rect = { x: 0, y: 250, width: 1080, height: 1420 };
const REEL_GRID: Rect = { x: 0, y: 240, width: 1080, height: 1440 };

/** Reviewed in 2026. Order is the order of the table. */
export const SIZES: readonly SizeEntry[] = [
  {
    id: 'ig-square',
    platform: 'instagram',
    use: 'post',
    width: 1080,
    height: 1080,
    ratio: code`1:1`,
    tip: 'tipSquare',
  },
  {
    id: 'ig-portrait',
    platform: 'instagram',
    use: 'post',
    width: 1080,
    height: 1350,
    ratio: code`4:5`,
    tip: 'tipFeedMost',
  },
  {
    id: 'ig-grid',
    platform: 'instagram',
    use: 'post',
    width: 1080,
    height: 1440,
    ratio: code`3:4`,
    tip: 'tipGrid',
  },
  {
    id: 'ig-landscape',
    platform: 'instagram',
    use: 'post',
    width: 1080,
    height: 566,
    ratio: code`1.91:1`,
    tip: 'tipLandscape',
  },
  {
    id: 'ig-story',
    platform: 'instagram',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipStory',
    safe: STORY_SAFE,
  },
  {
    id: 'ig-reel',
    platform: 'instagram',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipReel',
    safe: REEL_GRID,
  },
  {
    id: 'ig-profile',
    platform: 'instagram',
    use: 'profile',
    width: 320,
    height: 320,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'fb-feed',
    platform: 'facebook',
    use: 'post',
    width: 1080,
    height: 1350,
    ratio: code`4:5`,
    tip: 'tipFeedMost',
  },
  {
    id: 'fb-link',
    platform: 'facebook',
    use: 'post',
    width: 1200,
    height: 630,
    ratio: code`1.91:1`,
    tip: 'tipLink',
  },
  {
    id: 'fb-story',
    platform: 'facebook',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipStory',
    safe: STORY_SAFE,
  },
  {
    id: 'fb-cover',
    platform: 'facebook',
    use: 'profile',
    width: 851,
    height: 315,
    ratio: code`2.7:1`,
    tip: 'tipCover',
    safe: { x: 146, y: 0, width: 560, height: 315 },
  },
  {
    id: 'fb-profile',
    platform: 'facebook',
    use: 'profile',
    width: 320,
    height: 320,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'x-post',
    platform: 'x',
    use: 'post',
    width: 1600,
    height: 900,
    ratio: code`16:9`,
    tip: 'tipXPost',
  },
  {
    id: 'x-card',
    platform: 'x',
    use: 'post',
    width: 1200,
    height: 628,
    ratio: code`1.91:1`,
    tip: 'tipLink',
  },
  {
    id: 'x-header',
    platform: 'x',
    use: 'profile',
    width: 1500,
    height: 500,
    ratio: code`3:1`,
    tip: 'tipXHeader',
  },
  {
    id: 'x-profile',
    platform: 'x',
    use: 'profile',
    width: 400,
    height: 400,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'li-square',
    platform: 'linkedin',
    use: 'post',
    width: 1200,
    height: 1200,
    ratio: code`1:1`,
    tip: 'tipFeedMost',
  },
  {
    id: 'li-landscape',
    platform: 'linkedin',
    use: 'post',
    width: 1200,
    height: 627,
    ratio: code`1.91:1`,
    tip: 'tipLink',
  },
  {
    id: 'li-banner',
    platform: 'linkedin',
    use: 'profile',
    width: 1584,
    height: 396,
    ratio: code`4:1`,
    tip: 'tipLiBanner',
  },
  {
    id: 'li-company',
    platform: 'linkedin',
    use: 'profile',
    width: 1128,
    height: 191,
    ratio: code`5.9:1`,
    tip: 'tipLiCompany',
  },
  {
    id: 'li-profile',
    platform: 'linkedin',
    use: 'profile',
    width: 400,
    height: 400,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'yt-thumb',
    platform: 'youtube',
    use: 'post',
    width: 1280,
    height: 720,
    ratio: code`16:9`,
    tip: 'tipThumb',
  },
  {
    id: 'yt-video',
    platform: 'youtube',
    use: 'vertical',
    width: 1920,
    height: 1080,
    ratio: code`16:9`,
    tip: 'tipVideo',
  },
  {
    id: 'yt-short',
    platform: 'youtube',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipShort',
  },
  {
    id: 'yt-banner',
    platform: 'youtube',
    use: 'profile',
    width: 2560,
    height: 1440,
    ratio: code`16:9`,
    tip: 'tipYtBanner',
    safe: { x: 507, y: 508, width: 1546, height: 423 },
  },
  {
    id: 'yt-profile',
    platform: 'youtube',
    use: 'profile',
    width: 800,
    height: 800,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'tt-video',
    platform: 'tiktok',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipTikTok',
  },
  {
    id: 'tt-profile',
    platform: 'tiktok',
    use: 'profile',
    width: 200,
    height: 200,
    ratio: code`1:1`,
    tip: 'tipCircle',
    circle: true,
  },
  {
    id: 'pin-standard',
    platform: 'pinterest',
    use: 'post',
    width: 1000,
    height: 1500,
    ratio: code`2:3`,
    tip: 'tipPin',
  },
  {
    id: 'pin-video',
    platform: 'pinterest',
    use: 'vertical',
    width: 1080,
    height: 1920,
    ratio: code`9:16`,
    tip: 'tipShort',
  },
];

export function filterSizes(values: Pick<Options, 'platform' | 'use'>): SizeEntry[] {
  return SIZES.filter(
    (entry) =>
      (values.platform === 'all' || entry.platform === values.platform) &&
      (values.use === 'all' || entry.use === values.use),
  );
}

export const platformName = (id: PlatformId): string => s[id];
export const sizeName = (id: SizeId): string => s[id];

export function templateFileName(entry: SizeEntry): string {
  return code`${entry.id}-${entry.width}x${entry.height}-template.png`;
}

export function calculate(values: Options): Readout {
  const entries = filterSizes(values);
  if (entries.length === 0) {
    return { summary: { tone: 'info', text: s.noneMatch }, sections: [] };
  }
  return {
    summary: { tone: 'info', text: s.showing(entries.length) },
    sections: [
      {
        kind: 'table',
        columns: [s.colPlatform, s.colImage, s.colSize, s.colRatio, s.colTip],
        rows: entries.map((entry) => [
          platformName(entry.platform),
          sizeName(entry.id),
          s.pixels(entry.width, entry.height),
          entry.ratio,
          s[entry.tip],
        ]),
      },
      { kind: 'note', tone: 'neutral', text: s.reviewed },
    ],
  };
}

export type TemplateLayout = {
  width: number;
  height: number;
  /** Text size for the caption, in pixels. */
  fontPx: number;
  safe: Rect | null;
  circle: { cx: number; cy: number; r: number } | null;
  /** Gap between grid lines. */
  grid: number;
};

export function templateLayout(entry: SizeEntry): TemplateLayout {
  const short = Math.min(entry.width, entry.height);
  return {
    width: entry.width,
    height: entry.height,
    fontPx: Math.max(10, Math.round(short / 16)),
    safe: entry.safe ?? null,
    circle: entry.circle
      ? { cx: entry.width / 2, cy: entry.height / 2, r: Math.min(entry.width, entry.height) / 2 }
      : null,
    grid: Math.max(10, Math.round(short / 10)),
  };
}
