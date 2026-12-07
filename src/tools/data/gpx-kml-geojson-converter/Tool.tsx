'use client';

import { FileUp, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { readText } from '@/lib/files';
import {
  Button,
  CopyButton,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  Segmented,
  Select,
  Spinner,
  TextArea,
  Toggle,
  ToolLayout,
  useFieldValues,
  useLiveResult,
  useToolFileTarget,
} from '@/ui';
import {
  convertGeospatial,
  formatDistanceKm,
  formatElevationMeters,
  formatInt,
  MAX_FILE_BYTES,
  sourceFormatLabel,
  type BBox,
  type GeoFeatureCollection,
  type Position,
} from './logic';
import {
  fields,
  OUTPUT_FORMAT_LABELS,
  PRECISION_LABELS,
  type OutputFormat,
  type PrecisionChoice,
} from './options';
import { s } from './strings';

const FORMAT_OPTIONS = (Object.keys(OUTPUT_FORMAT_LABELS) as OutputFormat[]).map((value) => ({
  value,
  label: OUTPUT_FORMAT_LABELS[value],
}));

const PRECISION_OPTIONS = (Object.keys(PRECISION_LABELS) as PrecisionChoice[]).map((value) => ({
  value,
  label: PRECISION_LABELS[value],
}));

function OfflineVectorPreview({
  collection,
  bbox,
}: {
  collection: GeoFeatureCollection;
  bbox: BBox;
}) {
  const width = 640;
  const height = 280;
  const pad = 28;

  const [minLon, minLat, maxLon, maxLat] = bbox;
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
  const rawW = (maxLon - minLon) * cosLat;
  const rawH = maxLat - minLat;

  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const scale =
    rawW === 0 && rawH === 0
      ? 1
      : Math.min(innerW / Math.max(rawW, 1e-6), innerH / Math.max(rawH, 1e-6));

  const contentW = rawW * scale;
  const contentH = rawH * scale;
  const offsetX = pad + (innerW - contentW) / 2;
  const offsetY = pad + (innerH - contentH) / 2;

  const project = (pos: Position): [number, number] => {
    if (rawW === 0 && rawH === 0) return [width / 2, height / 2];
    const x = offsetX + (pos[0] - minLon) * cosLat * scale;
    const y = offsetY + (maxLat - pos[1]) * scale;
    return [x, y];
  };

  const toPath = (coords: Position[], close: boolean): string => {
    if (coords.length === 0) return '';
    return (
      coords
        .map((p, idx) => {
          const [x, y] = project(p);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ') + (close ? ' Z' : '')
    );
  };

  const polygons: string[] = [];
  const lines: string[] = [];
  const points: Array<{ x: number; y: number; key: string }> = [];

  collection.features.forEach((f, fIdx) => {
    const g = f.geometry;
    if (g.type === 'Point') {
      const [x, y] = project(g.coordinates);
      points.push({ x, y, key: `pt-${fIdx}` });
    } else if (g.type === 'MultiPoint') {
      g.coordinates.forEach((p, i) => {
        const [x, y] = project(p);
        points.push({ x, y, key: `mpt-${fIdx}-${i}` });
      });
    } else if (g.type === 'LineString') {
      const d = toPath(g.coordinates, false);
      if (d) lines.push(d);
    } else if (g.type === 'MultiLineString') {
      for (const seg of g.coordinates) {
        const d = toPath(seg, false);
        if (d) lines.push(d);
      }
    } else if (g.type === 'Polygon') {
      const d = g.coordinates.map((ring) => toPath(ring, true)).join(' ');
      if (d) polygons.push(d);
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) {
        const d = poly.map((ring) => toPath(ring, true)).join(' ');
        if (d) polygons.push(d);
      }
    }
  });

  const gridCols = [0.2, 0.4, 0.6, 0.8];
  const gridRows = [0.25, 0.5, 0.75];

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="overflow-hidden rounded-md border border-line bg-sunken">
        <svg
          data-testid="geo-preview-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={s.previewPane}
          className="block h-auto w-full"
        >
          {gridCols.map((f) => (
            <line
              key={`c-${f}`}
              x1={width * f}
              y1={0}
              x2={width * f}
              y2={height}
              stroke="var(--line)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
          ))}
          {gridRows.map((f) => (
            <line
              key={`r-${f}`}
              x1={0}
              y1={height * f}
              x2={width}
              y2={height * f}
              stroke="var(--line)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
          ))}
          {polygons.map((d, idx) => (
            <path
              key={`poly-${idx}`}
              d={d}
              fill="var(--accent-soft)"
              fillRule="evenodd"
              stroke="var(--accent)"
              strokeWidth={1.75}
              strokeLinejoin="round"
            />
          ))}
          {lines.map((d, idx) => (
            <path
              key={`line-${idx}`}
              d={d}
              fill="none"
              stroke="var(--accent-text)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {points.map((pt) => (
            <circle
              key={pt.key}
              cx={pt.x}
              cy={pt.y}
              r={4.5}
              fill="var(--ok)"
              stroke="var(--surface)"
              strokeWidth={1.75}
            />
          ))}
        </svg>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-2xs text-ink-faint tabular sm:text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block size-2 rounded-full bg-ok" />
            {s.previewLegendPoint}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-0.5 w-3 rounded bg-accent-text" />
            {s.previewLegendLine}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-2.5 rounded-xs border border-accent bg-accent-soft"
            />
            {s.previewLegendPolygon}
          </span>
        </div>
        <span>
          {s.bboxSummary(
            minLat.toFixed(4),
            minLon.toFixed(4),
            maxLat.toFixed(4),
            maxLon.toFixed(4),
          )}
        </span>
      </div>
    </div>
  );
}

export default function GpxKmlGeojsonConverter() {
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const [text, setText] = useState<string>(s.sampleGpxText);
  const [sourceStem, setSourceStem] = useState<string>('route');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadFile(file: File) {
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(s.errorFileTooLarge(Math.round(MAX_FILE_BYTES / (1024 * 1024))));
      return;
    }
    try {
      const contents = await readText(file);
      setText(contents);
      const stem = file.name.replace(/\.[^.]+$/, '').trim() || 'route';
      setSourceStem(stem);
    } catch {
      setFileError(s.errorFileRead);
    }
  }

  useToolFileTarget({
    accept: ['.gpx', '.kml', '.geojson', '.json', '.xml'],
    multiple: false,
    receive: (incoming) => {
      if (incoming[0]) void loadFile(incoming[0]);
    },
  });

  const job = useMemo(
    () => ({
      text,
      targetFormat: values.targetFormat,
      precision: values.precision,
      pretty: values.pretty,
      includeElevation: values.includeElevation,
    }),
    [text, values.targetFormat, values.precision, values.pretty, values.includeElevation],
  );

  const { outcome, pending } = useLiveResult(
    job,
    async (current) => {
      if (!current.text.trim()) return null;
      return convertGeospatial(current.text, {
        targetFormat: current.targetFormat,
        precision: current.precision,
        pretty: current.pretty,
        includeElevation: current.includeElevation,
      });
    },
    120,
  );

  const result = outcome?.ok ? outcome.value : null;
  const convertError = outcome && !outcome.ok ? outcome.error : null;

  async function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await loadFile(file);
  }

  const downloadFilename = result ? `${sourceStem}.${result.extension}` : 'converted.geojson';

  return (
    <ToolLayout className="flex flex-col gap-4">
      {/* Top KPI summary strip */}
      <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statDetected}</span>
          <p
            data-testid="detected-format"
            className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
          >
            {result ? sourceFormatLabel(result.sourceFormat) : s.statUnknown}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {result
              ? s.featureCounts(
                  result.stats.pointFeatures,
                  result.stats.lineFeatures,
                  result.stats.polygonFeatures,
                )
              : s.statNone}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statFeatures}</span>
          <p
            data-testid="feature-count"
            className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
          >
            {result
              ? s.featuresPtsValue(
                  formatInt(result.stats.featureCount),
                  formatInt(result.stats.vertexCount),
                )
              : s.statNone}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {result?.stats.hasElevation ? s.includeElevationLabel : s.noElevationDetail}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statDistance}</span>
          <p
            data-testid="track-distance"
            className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
          >
            {result ? formatDistanceKm(result.stats.distanceKm) : s.statNone}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {result && result.stats.distanceKm > 0
              ? s.distanceDetail(result.stats.distanceMiles.toFixed(2))
              : s.statNone}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statElevation}</span>
          <p className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl">
            {result && result.stats.elevationGainM !== null
              ? `+${formatElevationMeters(result.stats.elevationGainM)}`
              : s.statNone}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {result && result.stats.elevationLossM !== null
              ? s.elevationDetail(`-${formatElevationMeters(result.stats.elevationLossM)}`)
              : s.noElevationDetail}
          </p>
        </div>
      </div>

      {/* Main 2-column workspace */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
        {/* Left column: Source input + Offline preview */}
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.inputPane}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".gpx,.kml,.geojson,.json,.xml,application/geo+json,application/gpx+xml,application/vnd.google-earth.kml+xml,application/xml,text/xml"
                  onChange={handleFileInputChange}
                  className="sr-only"
                  aria-label={s.uploadFile}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<FileUp aria-hidden="true" />}
                  onClick={() => fileInputRef.current?.click()}
                  title={s.uploadFileHint}
                >
                  {s.uploadFile}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={text.length === 0}
                  onClick={() => {
                    setText('');
                    setFileError(null);
                  }}
                >
                  {s.clear}
                </Button>
              </div>
            }
          >
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-ink-faint">{s.samplesLabel}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => {
                    setText(s.sampleGpxText);
                    setSourceStem('coastal-ridge');
                    setFileError(null);
                  }}
                >
                  {s.sampleGpx}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setText(s.sampleKmlText);
                    setSourceStem('harbor-park');
                    setFileError(null);
                  }}
                >
                  {s.sampleKml}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setText(s.sampleGeojsonText);
                    setSourceStem('riverfront-bikeway');
                    setFileError(null);
                  }}
                >
                  {s.sampleGeojson}
                </Button>
              </div>

              {fileError ? (
                <Notice tone="danger" role="alert">
                  {fileError}
                </Notice>
              ) : null}

              <TextArea
                label={s.inputLabel}
                hideLabel
                value={text}
                onChange={(next) => {
                  setText(next);
                  setFileError(null);
                }}
                placeholder={s.inputPlaceholder}
                rows={11}
                mono
              />
            </div>
          </Pane>

          <Pane title={s.previewPane}>
            {result && result.stats.bbox ? (
              <div className="flex min-w-0 flex-col gap-2">
                <OfflineVectorPreview collection={result.collection} bbox={result.stats.bbox} />
                <p className="text-xs text-ink-faint">{s.previewNote}</p>
              </div>
            ) : (
              <EmptyState title={s.previewEmptyTitle}>{s.previewEmptyText}</EmptyState>
            )}
          </Pane>
        </div>

        {/* Right column: Options + Converted output */}
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.outputPane}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                {pending ? <Spinner /> : null}
                <CopyButton
                  text={result?.output ?? ''}
                  label={s.copyOutput}
                  what={s.copyOutputWhat}
                  disabled={!result}
                />
                <DownloadButton
                  filename={downloadFilename}
                  content={result?.output ?? ''}
                  type={result?.mimeType ?? 'text/plain'}
                  label={s.downloadOutput}
                  what={s.downloadOutputWhat(result?.extension ?? 'geojson')}
                  variant="primary"
                  disabled={!result}
                />
              </div>
            }
          >
            <div className="flex min-w-0 flex-col gap-3.5">
              <Segmented
                label={s.targetFormatLabel}
                value={values.targetFormat}
                onChange={(next) => set('targetFormat', next)}
                options={FORMAT_OPTIONS}
              />

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                <Select
                  label={s.precisionLabel}
                  value={values.precision}
                  onChange={(next) => set('precision', next)}
                  options={PRECISION_OPTIONS}
                />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1">
                  <Toggle
                    label={s.prettyLabel}
                    checked={values.pretty}
                    disabled={values.targetFormat === 'csv'}
                    onChange={(next) => set('pretty', next)}
                  />
                  <Toggle
                    label={s.includeElevationLabel}
                    checked={values.includeElevation}
                    onChange={(next) => set('includeElevation', next)}
                  />
                </div>
              </div>

              {convertError ? <ErrorNotice error={convertError} /> : null}

              {result?.convertedPolygonsToTracks ? (
                <Notice tone="info">{s.gpxPolygonNote}</Notice>
              ) : null}

              <TextArea
                label={s.outputLabel}
                hideLabel
                readOnly
                value={result?.output ?? ''}
                rows={18}
                mono
                data-testid="geo-output"
              />
            </div>
          </Pane>
        </div>
      </div>

      <Notice tone="info">{s.privacyNotice}</Notice>
    </ToolLayout>
  );
}
