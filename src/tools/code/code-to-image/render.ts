import { code } from '@/lib/strings';
import { highlightLines, type LanguageId } from './highlight';
import {
  MONO_STACK,
  SANS_STACK,
  buildSvg,
  checkPixels,
  checkSource,
  colorFor,
  computeLayout,
  expandTabs,
  normaliseSource,
  type Layout,
  type Line,
  type Look,
} from './logic';
import type { Options } from './options';
import { SAMPLE_CODE, SAMPLE_TOKENS } from './sample';
import { BACKGROUNDS, THEMES } from './themes';

const TITLE_SIZE = 13;
const DOTS = ['#ff5f57', '#febc2e', '#28c840'];

let cached: { language: LanguageId; text: string; lines: Promise<Line[]> } | null = null;

/** Tokens for the code, highlighting each distinct text once. The sample needs no download. */
function tokensFor(text: string, language: LanguageId): Promise<Line[]> {
  if (language === 'typescript' && text === normaliseSource(SAMPLE_CODE)) {
    return Promise.resolve(
      SAMPLE_TOKENS.map((line) => line.map(([part, scope]) => ({ text: part, scope }))),
    );
  }
  if (!cached || cached.language !== language || cached.text !== text) {
    cached = { language, text, lines: highlightLines(text, language) };
  }
  return cached.lines;
}

let scratch: CanvasRenderingContext2D | null = null;

function measurer(font: string): (text: string) => number {
  scratch ??= document.createElement('canvas').getContext('2d');
  const context = scratch;
  return (text) => {
    if (!context) return Array.from(text).length * 0.6 * Number.parseFloat(font);
    context.font = font;
    return context.measureText(text).width;
  };
}

function monoFont(size: number): string {
  return code`${size}px ${MONO_STACK}`;
}

function look(values: Options): Look {
  return {
    theme: values.theme,
    background: values.background,
    backgroundColor: values.backgroundColor,
    fontSize: values.fontSize,
    window: values.window,
    title: values.title,
    lineNumbers: values.lineNumbers,
  };
}

function layoutFor(values: Options): Layout {
  const lines = checkSource(values.code, Number(values.tabWidth));
  return computeLayout(
    lines,
    { ...look(values), padding: values.padding },
    measurer(monoFont(values.fontSize)),
    measurer(code`${TITLE_SIZE}px ${SANS_STACK}`),
  );
}

/** The canvas size for these values; a small placeholder when they cannot be drawn. */
export function sizeFor(values: Options): { width: number; height: number } {
  try {
    const layout = layoutFor(values);
    const scale = Number(values.scale);
    checkPixels(layout, scale);
    return { width: Math.ceil(layout.width * scale), height: Math.ceil(layout.height * scale) };
  } catch {
    return { width: 640, height: 360 };
  }
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

export async function drawCode(context: CanvasRenderingContext2D, values: Options): Promise<void> {
  const layout = layoutFor(values);
  const scale = Number(values.scale);
  checkPixels(layout, scale);
  const text = normaliseSource(values.code);
  const lines = expandTabs(await tokensFor(text, values.language), Number(values.tabWidth));
  const theme = THEMES[values.theme];
  const background = BACKGROUNDS[values.background];
  const { frame } = layout;

  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, layout.width, layout.height);
  if (background.kind === 'gradient') {
    const gradient = context.createLinearGradient(0, 0, layout.width, layout.height);
    gradient.addColorStop(0, background.from);
    gradient.addColorStop(1, background.to);
    context.fillStyle = gradient;
    context.fillRect(0, 0, layout.width, layout.height);
  } else if (background.kind === 'solid') {
    context.fillStyle = values.backgroundColor;
    context.fillRect(0, 0, layout.width, layout.height);
  }

  context.save();
  context.shadowColor = 'rgba(0, 0, 0, 0.35)';
  context.shadowBlur = 40;
  context.shadowOffsetY = 16;
  roundedRect(context, frame.x, frame.y, frame.width, frame.height, frame.radius);
  context.fillStyle = theme.window;
  context.fill();
  context.restore();
  roundedRect(
    context,
    frame.x + 0.5,
    frame.y + 0.5,
    frame.width - 1,
    frame.height - 1,
    frame.radius,
  );
  context.strokeStyle = theme.border;
  context.lineWidth = 1;
  context.stroke();

  context.textBaseline = 'middle';
  if (values.window) {
    const cy = frame.y + layout.chromeHeight / 2;
    DOTS.forEach((fill, index) => {
      context.beginPath();
      context.arc(frame.x + 20 + index * 20, cy, 6, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
    });
    const title = values.title.trim();
    if (title) {
      context.font = code`${TITLE_SIZE}px ${SANS_STACK}`;
      context.fillStyle = theme.chromeTitle;
      context.textAlign = 'center';
      context.fillText(title, frame.x + frame.width / 2, cy);
    }
  }

  context.font = monoFont(values.fontSize);
  lines.forEach((line, index) => {
    const y = layout.textY + index * layout.lineHeight + layout.lineHeight / 2;
    if (values.lineNumbers) {
      context.textAlign = 'right';
      context.fillStyle = theme.lineNumber;
      context.fillText(String(index + 1), layout.textX - Math.round(values.fontSize * 0.9), y);
    }
    context.textAlign = 'left';
    let x = layout.textX;
    for (const token of line) {
      context.fillStyle = colorFor(theme, token.scope);
      context.fillText(token.text, x, y);
      x += context.measureText(token.text).width;
    }
  });
}

export async function svgFor(values: Options): Promise<string> {
  const layout = layoutFor(values);
  const text = normaliseSource(values.code);
  const lines = expandTabs(await tokensFor(text, values.language), Number(values.tabWidth));
  return buildSvg(lines, layout, look(values));
}

export function lineCountOf(values: Options): number {
  return normaliseSource(values.code).split('\n').length;
}
