'use client';

import { FileUp, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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

const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 280;
const PREVIEW_PAD = 28;
const PREVIEW_MAX_VERTICES = 4000;
const PREVIEW_MAX_POINTS = 500;
const PREVIEW_MAX_POLYGONS = 1000;
const GRID_COLS = [0.2, 0.4, 0.6, 0.8] as const;
const GRID_ROWS = [0.25, 0.5, 0.75] as const;

function OfflineVectorPreview({
  collection,
  bbox,
}: {
  collection: GeoFeatureCollection;
  bbox: BBox;
}) {
  const [minLon, minLat, maxLon, maxLat] = bbox;

  const { polygons, linePath, points } = useMemo(() => {
    const midLat = (minLat + maxLat) / 2;
    const cosLat = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const rawW = (maxLon - minLon) * cosLat;
    const rawH = maxLat - minLat;

    const innerW = PREVIEW_WIDTH - PREVIEW_PAD * 2;
    const innerH = PREVIEW_HEIGHT - PREVIEW_PAD * 2;
    const scale =
      rawW === 0 && rawH === 0
        ? 1
        : Math.min(innerW / Math.max(rawW, 1e-6), innerH / Math.max(rawH, 1e-6));

    const contentW = rawW * scale;
    const contentH = rawH * scale;
    const offsetX = PREVIEW_PAD + (innerW - contentW) / 2;
    const offsetY = PREVIEW_PAD + (innerH - contentH) / 2;

    const project = (pos: Position): [number, number] => {
      if (rawW === 0 && rawH === 0) return [PREVIEW_WIDTH / 2, PREVIEW_HEIGHT / 2];
      const x = offsetX + (pos[0] - minLon) * cosLat * scale;
      const y = offsetY + (maxLat - pos[1]) * scale;
      return [x, y];
    };

    // Count total vertices, points, and polygons up front so huge GPX/GeoJSON files
    // downsample smoothly instead of flooding the SVG DOM with 50k+ nodes.
    let totalVertices = 0;
    let totalPoints = 0;
    let totalPolygons = 0;
    for (const f of collection.features) {
      const g = f.geometry;
      if (g.type === 'Point') totalPoints += 1;
      else if (g.type === 'MultiPoint') totalPoints += g.coordinates.length;
      else if (g.type === 'LineString') totalVertices += g.coordinates.length;
      else if (g.type === 'MultiLineString') {
        for (const seg of g.coordinates) totalVertices += seg.length;
      } else if (g.type === 'Polygon') {
        totalPolygons += 1;
        for (const ring of g.coordinates) totalVertices += ring.length;
      } else if (g.type === 'MultiPolygon') {
        totalPolygons += g.coordinates.length;
        for (const poly of g.coordinates) {
          for (const ring of poly) totalVertices += ring.length;
        }
      }
    }

    const vertexStride =
      totalVertices > PREVIEW_MAX_VERTICES ? Math.ceil(totalVertices / PREVIEW_MAX_VERTICES) : 1;
    const pointStride =
      totalPoints > PREVIEW_MAX_POINTS ? Math.ceil(totalPoints / PREVIEW_MAX_POINTS) : 1;
    const polygonStride =
      totalPolygons > PREVIEW_MAX_POLYGONS ? Math.ceil(totalPolygons / PREVIEW_MAX_POLYGONS) : 1;

    const toPath = (coords: Position[], close: boolean): string => {
      const len = coords.length;
      if (len === 0) return '';
      const segments: string[] = [];
      let lastX = Number.NaN;
      let lastY = Number.NaN;
      const emit = (pos: Position, isFirst: boolean) => {
        const [rawX, rawY] = project(pos);
        const x = Math.round(rawX * 10) / 10;
        const y = Math.round(rawY * 10) / 10;
        if (!isFirst && x === lastX && y === lastY) return;
        lastX = x;
        lastY = y;
        segments.push(`${segments.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
      };
      const stride =
        close && len > 3
          ? Math.min(vertexStride, Math.max(1, Math.floor((len - 1) / 3)))
          : vertexStride;
      for (let i = 0; i < len; i += stride) {
        const pos = coords[i];
        if (pos) emit(pos, i === 0);
      }
      if (stride > 1 && (len - 1) % stride !== 0) {
        const last = coords[len - 1];
        if (last) emit(last, false);
      }
      if (segments.length === 0) return '';
      return close ? `${segments.join(' ')} Z` : segments.join(' ');
    };

    const nextPolygons: string[] = [];
    const nextLines: string[] = [];
    const nextPoints: Array<{ x: number; y: number; key: string }> = [];
    let pointIndex = 0;
    let polygonIndex = 0;

    collection.features.forEach((f, fIdx) => {
      const g = f.geometry;
      if (g.type === 'Point') {
        if (pointIndex % pointStride === 0 && nextPoints.length < PREVIEW_MAX_POINTS) {
          const [x, y] = project(g.coordinates);
          nextPoints.push({ x, y, key: `pt-${fIdx}` });
        }
        pointIndex += 1;
      } else if (g.type === 'MultiPoint') {
        for (let i = 0; i < g.coordinates.length; i += 1) {
          if (pointIndex % pointStride === 0 && nextPoints.length < PREVIEW_MAX_POINTS) {
            const p = g.coordinates[i];
            if (p) {
              const [x, y] = project(p);
              nextPoints.push({ x, y, key: `mpt-${fIdx}-${i}` });
            }
          }
          pointIndex += 1;
        }
      } else if (g.type === 'LineString') {
        const d = toPath(g.coordinates, false);
        if (d) nextLines.push(d);
      } else if (g.type === 'MultiLineString') {
        for (const seg of g.coordinates) {
          const d = toPath(seg, false);
          if (d) nextLines.push(d);
        }
      } else if (g.type === 'Polygon') {
        if (polygonIndex % polygonStride === 0 && nextPolygons.length < PREVIEW_MAX_POLYGONS) {
          const d = g.coordinates
            .map((ring) => toPath(ring, true))
            .filter(Boolean)
            .join(' ');
          if (d) nextPolygons.push(d);
        }
        polygonIndex += 1;
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          if (polygonIndex % polygonStride === 0 && nextPolygons.length < PREVIEW_MAX_POLYGONS) {
            const d = poly
              .map((ring) => toPath(ring, true))
              .filter(Boolean)
              .join(' ');
            if (d) nextPolygons.push(d);
          }
          polygonIndex += 1;
        }
      }
    });

    return {
      polygons: nextPolygons,
      linePath: nextLines.join(' '),
      points: nextPoints,
    };
  }, [collection, minLon, minLat, maxLon, maxLat]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="overflow-hidden rounded-md border border-line bg-sunken">
        <svg
          data-testid="geo-preview-svg"
          viewBox={`0 0 ${PREVIEW_WIDTH} ${PREVIEW_HEIGHT}`}
          role="img"
          aria-label={s.previewPane}
          className="block h-auto w-full"
        >
          {GRID_COLS.map((f) => (
            <line
              key={`c-${f}`}
              x1={PREVIEW_WIDTH * f}
              y1={0}
              x2={PREVIEW_WIDTH * f}
              y2={PREVIEW_HEIGHT}
              stroke="var(--line)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
          ))}
          {GRID_ROWS.map((f) => (
            <line
              key={`r-${f}`}
              x1={0}
              y1={PREVIEW_HEIGHT * f}
              x2={PREVIEW_WIDTH}
              y2={PREVIEW_HEIGHT * f}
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
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke="var(--accent-text)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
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
  const mountedRef = useRef(true);
  const loadTokenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function loadFile(file: File) {
    const token = ++loadTokenRef.current;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(s.errorFileTooLarge(Math.round(MAX_FILE_BYTES / (1024 * 1024))));
      return;
    }
    try {
      const contents = await readText(file);
      if (!mountedRef.current || loadTokenRef.current !== token) return;
      setText(contents);
      const stem = file.name.replace(/\.[^.]+$/, '').trim() || 'route';
      setSourceStem(stem);
    } catch {
      if (!mountedRef.current || loadTokenRef.current !== token) return;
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
                    loadTokenRef.current += 1;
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
                    loadTokenRef.current += 1;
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
                    loadTokenRef.current += 1;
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
                    loadTokenRef.current += 1;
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
                  loadTokenRef.current += 1;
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
