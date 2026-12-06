import type { FrameKind, FrameLook, FrameOptions, Size } from '@/engines/screenshot-frame';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Size of the stand-in page shown before a screenshot is chosen. */
export function sampleSize(frame: FrameKind): Size {
  return frame === 'phone' ? { width: 1080, height: 2340 } : { width: 1440, height: 900 };
}

export function frameOptions(values: Options): FrameOptions {
  return {
    kind: values.frame,
    shadow: values.shadow,
    padding: values.padding,
    tilt: values.frame === 'laptop' ? values.tilt : 0,
  };
}

export function frameLook(values: Options): FrameLook {
  return {
    theme: values.theme,
    title: values.title,
    address: values.address,
    bodyColor: values.bodyColor,
    background: values.transparent ? null : values.background,
  };
}

const FILE_STEM: Record<FrameKind, string> = {
  browser: code`browser-mockup`,
  mac: code`mac-window`,
  windows: code`windows-window`,
  phone: code`phone-mockup`,
  laptop: code`laptop-mockup`,
};

export function fileName(values: Pick<Options, 'frame'>): string {
  return FILE_STEM[values.frame];
}

export function describeFrame(values: Pick<Options, 'frame' | 'title' | 'address'>): string {
  const title = values.title.trim();
  switch (values.frame) {
    case 'browser':
      return s.altBrowser(values.address.trim());
    case 'mac':
      return s.altMac(title);
    case 'windows':
      return s.altWindows(title);
    case 'phone':
      return s.altPhone;
    case 'laptop':
      return s.altLaptop;
  }
}
