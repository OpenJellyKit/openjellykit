import type { Spectrogram } from '@/engines/audio-analysis';
import {
  IMAGE,
  MARGIN,
  PLOT,
  backgroundOf,
  frequencyTicks,
  renderPlot,
  timeTicks,
  type Analysis,
} from './logic';
import type { Options } from './options';

type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const rgb = ([red, green, blue]: readonly [number, number, number]) =>
  `rgb(${red}, ${green}, ${blue})`;

/**
 * Paints the whole image, axes included, so that the PNG download is the
 * picture on screen. Labels take the colour that contrasts with the map's
 * background, and are drawn in the system's sans-serif face.
 */
export function drawSpectrogram(
  context: Context2d,
  grid: Spectrogram,
  analysis: Analysis,
  options: Options,
): void {
  const background = backgroundOf(options.colorMap);
  const light = background[0] < 128;
  const ink = light ? '#d4d4d4' : '#3a3a3a';
  const line = light ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.18)';

  context.fillStyle = rgb(background);
  context.fillRect(0, 0, IMAGE.width, IMAGE.height);
  const pixels = renderPlot(grid, options, analysis.sampleRate);
  context.putImageData(new ImageData(pixels, PLOT.width, PLOT.height), MARGIN.left, MARGIN.top);

  context.font = '12px system-ui, sans-serif';
  context.fillStyle = ink;
  context.strokeStyle = line;
  context.lineWidth = 1;
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (const tick of frequencyTicks(options, analysis.sampleRate)) {
    const y = MARGIN.top + tick.position;
    context.fillText(tick.label, MARGIN.left - 8, y);
    context.beginPath();
    context.moveTo(MARGIN.left, Math.round(y) + 0.5);
    context.lineTo(MARGIN.left + PLOT.width, Math.round(y) + 0.5);
    context.stroke();
  }
  context.textAlign = 'center';
  context.textBaseline = 'top';
  for (const tick of timeTicks(analysis.seconds)) {
    const x = Math.min(MARGIN.left + tick.position, MARGIN.left + PLOT.width - 12);
    context.fillText(tick.label, Math.max(MARGIN.left + 8, x), MARGIN.top + PLOT.height + 8);
  }
}
