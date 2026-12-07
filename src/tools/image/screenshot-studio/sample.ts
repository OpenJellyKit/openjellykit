/*
 * The sample screenshot: a made-up dashboard drawn here from plain shapes and the system font,
 * so the studio has something to frame the moment it opens, and something worth hiding (an
 * address, a key) to try the blur on. Nothing in it is anyone's product.
 */

import { code } from '@/lib/strings';
import { s } from './strings';

export const SAMPLE_SIZE = { width: 1440, height: 900 } as const;

type Context = CanvasRenderingContext2D;

const FONT = code`system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
const INK = '#17202b';
const SOFT = '#5d6877';
const FAINT = '#97a1af';
const LINE = '#e6e9ee';
const PANEL = '#ffffff';
const PAGE = '#f5f6f8';
const ACCENT = '#0f8f8a';
const ACCENT_SOFT = '#dff3f1';

function box(context: Context, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function panel(context: Context, x: number, y: number, w: number, h: number) {
  box(context, x, y, w, h, 14);
  context.fillStyle = PANEL;
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = LINE;
  context.stroke();
}

function text(
  context: Context,
  words: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 400,
  align: CanvasTextAlign = 'left',
) {
  context.font = code`${weight} ${size}px ${FONT}`;
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = 'alphabetic';
  context.fillText(words, x, y);
}

/** Draws the sample onto a canvas of `SAMPLE_SIZE`. Every pixel ends up opaque. */
export function drawSample(context: Context): void {
  const { width, height } = SAMPLE_SIZE;
  context.fillStyle = PAGE;
  context.fillRect(0, 0, width, height);

  // The side bar.
  const side = 248;
  context.fillStyle = PANEL;
  context.fillRect(0, 0, side, height);
  context.fillStyle = LINE;
  context.fillRect(side, 0, 1, height);
  box(context, 28, 30, 34, 34, 10);
  context.fillStyle = ACCENT;
  context.fill();
  box(context, 38, 40, 14, 14, 4);
  context.fillStyle = PANEL;
  context.fill();
  text(context, s.sampleApp, 76, 54, 19, INK, 650);
  const nav = [
    s.sampleNavOverview,
    s.sampleNavProjects,
    s.sampleNavReports,
    s.sampleNavTeam,
    s.sampleNavSettings,
  ];
  nav.forEach((label, index) => {
    const y = 104 + index * 50;
    if (index === 0) {
      box(context, 16, y, side - 32, 40, 10);
      context.fillStyle = ACCENT_SOFT;
      context.fill();
    }
    context.beginPath();
    context.arc(40, y + 20, 5, 0, Math.PI * 2);
    context.fillStyle = index === 0 ? ACCENT : FAINT;
    context.fill();
    text(context, label, 60, y + 26, 16, index === 0 ? ACCENT : SOFT, index === 0 ? 600 : 500);
  });

  // The heading, the search field and the button.
  const left = side + 40;
  const right = width - 40;
  text(context, s.sampleTitle, left, 66, 30, INK, 680);
  text(context, s.sampleSubtitle, left, 96, 16, SOFT);
  box(context, right - 430, 36, 250, 44, 22);
  context.fillStyle = PANEL;
  context.fill();
  context.strokeStyle = LINE;
  context.stroke();
  context.beginPath();
  context.arc(right - 404, 57, 7, 0, Math.PI * 2);
  context.lineWidth = 2;
  context.strokeStyle = FAINT;
  context.stroke();
  context.lineWidth = 1;
  text(context, s.sampleSearch, right - 386, 63, 15, FAINT);
  box(context, right - 160, 36, 160, 44, 22);
  context.fillStyle = ACCENT;
  context.fill();
  text(context, s.sampleButton, right - 80, 63, 15, '#ffffff', 600, 'center');

  // Three figures.
  const stats = [
    [s.sampleVisitors, s.sampleVisitorsValue, s.sampleVisitorsChange],
    [s.sampleSignUps, s.sampleSignUpsValue, s.sampleSignUpsChange],
    [s.sampleConversion, s.sampleConversionValue, s.sampleConversionChange],
  ] as const;
  const gap = 24;
  const card = (right - left - gap * 2) / 3;
  stats.forEach(([label, value, change], index) => {
    const x = left + index * (card + gap);
    panel(context, x, 132, card, 138);
    text(context, label, x + 24, 172, 15, SOFT, 500);
    text(context, value, x + 24, 226, 40, INK, 680);
    box(context, x + card - 96, 150, 72, 28, 14);
    context.fillStyle = ACCENT_SOFT;
    context.fill();
    text(context, change, x + card - 60, 169, 14, ACCENT, 600, 'center');
  });

  // The chart.
  const chart = { x: left, y: 296, w: (right - left) * 0.62, h: height - 296 - 40 };
  panel(context, chart.x, chart.y, chart.w, chart.h);
  text(context, s.sampleChart, chart.x + 24, chart.y + 42, 17, INK, 620);
  const plot = { x: chart.x + 32, y: chart.y + 76, w: chart.w - 64, h: chart.h - 140 };
  context.fillStyle = LINE;
  for (let row = 0; row <= 4; row += 1) {
    context.fillRect(plot.x, plot.y + (plot.h * row) / 4, plot.w, 1);
  }
  const values = [0.42, 0.58, 0.5, 0.74, 0.66, 0.9, 0.8];
  const days = [
    s.sampleMon,
    s.sampleTue,
    s.sampleWed,
    s.sampleThu,
    s.sampleFri,
    s.sampleSat,
    s.sampleSun,
  ];
  const at = (index: number) => ({
    x: plot.x + (plot.w * index) / (values.length - 1),
    y: plot.y + plot.h * (1 - (values[index] ?? 0)),
  });
  const trace = () => {
    const first = at(0);
    context.moveTo(first.x, first.y);
    for (let index = 1; index < values.length; index += 1) {
      const from = at(index - 1);
      const to = at(index);
      const mid = (from.x + to.x) / 2;
      context.bezierCurveTo(mid, from.y, mid, to.y, to.x, to.y);
    }
  };
  context.beginPath();
  trace();
  context.lineTo(plot.x + plot.w, plot.y + plot.h);
  context.lineTo(plot.x, plot.y + plot.h);
  context.closePath();
  const area = context.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
  area.addColorStop(0, 'rgba(15, 143, 138, 0.24)');
  area.addColorStop(1, 'rgba(15, 143, 138, 0)');
  context.fillStyle = area;
  context.fill();
  context.beginPath();
  trace();
  context.lineWidth = 3.5;
  context.lineJoin = 'round';
  context.strokeStyle = ACCENT;
  context.stroke();
  days.forEach((day, index) => {
    const point = at(index);
    context.beginPath();
    context.arc(point.x, point.y, 5.5, 0, Math.PI * 2);
    context.fillStyle = PANEL;
    context.fill();
    context.lineWidth = 3;
    context.stroke();
    text(context, day, point.x, plot.y + plot.h + 34, 14, FAINT, 500, 'center');
  });
  context.lineWidth = 1;

  // The account panel: the private details a screenshot tends to carry.
  const account = { x: chart.x + chart.w + gap, y: chart.y, h: chart.h };
  const accountWidth = right - account.x;
  panel(context, account.x, account.y, accountWidth, account.h);
  text(context, s.sampleAccount, account.x + 24, account.y + 42, 17, INK, 620);
  context.beginPath();
  context.arc(account.x + 50, account.y + 104, 26, 0, Math.PI * 2);
  context.fillStyle = ACCENT_SOFT;
  context.fill();
  context.beginPath();
  context.arc(account.x + 50, account.y + 97, 9, 0, Math.PI * 2);
  context.fillStyle = ACCENT;
  context.fill();
  box(context, account.x + 35, account.y + 110, 30, 14, 7);
  context.fill();
  text(context, s.sampleSignedIn, account.x + 92, account.y + 96, 14, SOFT);
  text(context, s.sampleEmail, account.x + 92, account.y + 120, 16, INK, 600);
  const rows = [
    [s.sampleKeyLabel, s.sampleKey],
    [s.samplePlan, s.samplePlanValue],
  ] as const;
  rows.forEach(([label, value], index) => {
    const y = account.y + 172 + index * 84;
    context.fillStyle = LINE;
    context.fillRect(account.x + 24, y - 20, accountWidth - 48, 1);
    text(context, label, account.x + 24, y + 10, 14, SOFT);
    box(context, account.x + 24, y + 22, accountWidth - 48, 38, 9);
    context.fillStyle = PAGE;
    context.fill();
    text(context, value, account.x + 38, y + 47, 15, INK, 500);
  });
}
