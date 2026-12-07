'use client';

import {
  ArrowLeftRight,
  ArrowUpDown,
  FileUp,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { code } from '@/lib/strings';
import {
  Badge,
  Button,
  CopyButton,
  DownloadButton,
  EmptyState,
  Notice,
  NumberInput,
  Pane,
  Select,
  TextArea,
  Toggle,
  ToolLayout,
  useFieldValues,
  useToolFileTarget,
} from '@/ui';
import {
  analyzePath,
  appendSampleCommand,
  buildSvgMarkup,
  computeCanvasViewBox,
  extractPathData,
  flipPath,
  formatNum,
  formatPath,
  getCommandName,
  getParamLabels,
  isRelativeCommand,
  moveCommandPoint,
  normalizePathToOrigin,
  parseSvgPath,
  PRESETS,
  scalePath,
  toAbsolute,
  toggleCommandCase,
  toRelative,
  translatePath,
  type DragRole,
  type PathCommand,
  type PresetPath,
} from './logic';
import {
  fields,
  FILL_MODE_LABELS,
  PRECISION_LABELS,
  type FillMode,
  type PrecisionChoice,
} from './options';
import { s } from './strings';

const PRECISION_OPTIONS = (Object.keys(PRECISION_LABELS) as PrecisionChoice[]).map((value) => ({
  value,
  label: PRECISION_LABELS[value],
}));

const FILL_MODE_OPTIONS = (Object.keys(FILL_MODE_LABELS) as FillMode[]).map((value) => ({
  value,
  label: FILL_MODE_LABELS[value],
}));

type CanvasViewBox = ReturnType<typeof computeCanvasViewBox>;

interface DragState {
  commandIndex: number;
  role: DragRole;
  pointerId: number;
  lockedViewBox: CanvasViewBox;
}

const DEFAULT_PRESET = PRESETS[0]!;
const UTF8_ENCODER = new TextEncoder();

export default function Tool() {
  const { values, set } = useFieldValues(fields);
  const precision = Number(values.precision);

  const [rawInput, setRawInput] = useState<string>(DEFAULT_PRESET.d);
  const [activePreset, setActivePreset] = useState<PresetPath['id'] | null>(DEFAULT_PRESET.id);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [shiftX, setShiftX] = useState<number>(0);
  const [shiftY, setShiftY] = useState<number>(0);
  const [scaleFactor, setScaleFactor] = useState<number>(1);

  const [dragState, setDragState] = useState<DragState | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const extracted = useMemo(() => extractPathData(rawInput), [rawInput]);
  const parsed = useMemo(() => parseSvgPath(extracted.pathData), [extracted.pathData]);
  const analysis = useMemo(() => analyzePath(parsed.commands), [parsed.commands]);
  const computedViewBox = useMemo(() => computeCanvasViewBox(analysis.bounds), [analysis.bounds]);
  const viewBox = dragState ? dragState.lockedViewBox : computedViewBox;

  const formattedPath = useMemo(
    () => formatPath(parsed.commands, { precision, minify: values.minify }),
    [parsed.commands, precision, values.minify],
  );

  const svgMarkup = useMemo(
    () => buildSvgMarkup(formattedPath, analysis.bounds, values.fillMode),
    [formattedPath, analysis.bounds, values.fillMode],
  );

  const formattedBytes = useMemo(() => UTF8_ENCODER.encode(formattedPath).length, [formattedPath]);

  const commitCommands = useCallback(
    (
      nextCommands: readonly PathCommand[],
      nextPrecision = precision,
      nextMinify = values.minify,
    ) => {
      const next = formatPath(nextCommands, { precision: nextPrecision, minify: nextMinify });
      setRawInput(next);
      setActivePreset(null);
      setInfoNotice(null);
      setFileError(null);
    },
    [precision, values.minify],
  );

  const loadSvgFile = useCallback((file: File) => {
    setFileError(null);
    void file.text().then((text) => {
      const res = extractPathData(text);
      if (!res.foundPath || !res.pathData) {
        setFileError(s.noPathInSvg);
        return;
      }
      setRawInput(res.pathData);
      setActivePreset(null);
      setSelectedIndex(null);
      setInfoNotice(s.loadedFile(file.name));
    });
  }, []);

  useToolFileTarget({
    receive: (files) => {
      const first = files[0];
      if (first) loadSvgFile(first);
    },
  });

  const handleRawChange = (next: string) => {
    setRawInput(next);
    setActivePreset(null);
    setFileError(null);
    const res = extractPathData(next);
    if (res.extractedFromSvg && res.foundPath) {
      setInfoNotice(s.extractedFromSvg);
    } else if (res.extractedFromSvg && !res.foundPath) {
      setInfoNotice(null);
      setFileError(s.noPathInSvg);
    } else {
      setInfoNotice(null);
    }
  };

  const applyPreset = (preset: PresetPath) => {
    setRawInput(preset.d);
    setActivePreset(preset.id);
    setSelectedIndex(null);
    setInfoNotice(null);
    setFileError(null);
  };

  const clientToSvgPoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM?.();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        if (Number.isFinite(transformed.x) && Number.isFinite(transformed.y)) {
          return { x: transformed.x, y: transformed.y };
        }
      }
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const scale = Math.max(viewBox.width / rect.width, viewBox.height / rect.height);
      const renderedW = viewBox.width / scale;
      const renderedH = viewBox.height / scale;
      const offsetX = (rect.width - renderedW) / 2;
      const offsetY = (rect.height - renderedH) / 2;
      return {
        x: viewBox.x + (clientX - rect.left - offsetX) * scale,
        y: viewBox.y + (clientY - rect.top - offsetY) * scale,
      };
    },
    [viewBox],
  );

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    const updated = moveCommandPoint(
      parsed.commands,
      dragState.commandIndex,
      dragState.role,
      pt.x,
      pt.y,
      precision,
    );
    commitCommands(updated);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragState && e.pointerId === dragState.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      setDragState(null);
    }
  };

  const startDrag = (e: React.PointerEvent<SVGGElement>, commandIndex: number, role: DragRole) => {
    e.stopPropagation();
    setSelectedIndex(commandIndex);
    setDragState({ commandIndex, role, pointerId: e.pointerId, lockedViewBox: computedViewBox });
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Fallback for synthetic events
    }
  };

  const updateParamValue = (commandIndex: number, paramIndex: number, nextVal: number) => {
    if (!Number.isFinite(nextVal)) return;
    const updated = parsed.commands.map((cmd, idx) => {
      if (idx !== commandIndex) return cmd;
      const nextValues = [...cmd.values];
      nextValues[paramIndex] = nextVal;
      return { type: cmd.type, values: nextValues };
    });
    commitCommands(updated);
  };

  const deleteCommand = (commandIndex: number) => {
    const updated = parsed.commands.filter((_, idx) => idx !== commandIndex);
    if (selectedIndex === commandIndex) setSelectedIndex(null);
    else if (selectedIndex !== null && selectedIndex > commandIndex) {
      setSelectedIndex(selectedIndex - 1);
    }
    commitCommands(updated);
  };

  const applyCustomTransform = () => {
    let next = parsed.commands;
    if (scaleFactor !== 1 && scaleFactor !== 0 && Number.isFinite(scaleFactor)) {
      next = scalePath(next, scaleFactor, scaleFactor);
    }
    if ((shiftX !== 0 || shiftY !== 0) && Number.isFinite(shiftX) && Number.isFinite(shiftY)) {
      next = translatePath(next, shiftX, shiftY);
    }
    commitCommands(next);
    setShiftX(0);
    setShiftY(0);
    setScaleFactor(1);
  };

  const handlePrecisionChange = (nextVal: string) => {
    const choice = nextVal as PrecisionChoice;
    set('precision', choice);
    if (parsed.commands.length > 0) {
      commitCommands(parsed.commands, Number(choice), values.minify);
    }
  };

  const handleMinifyChange = (nextMinify: boolean) => {
    set('minify', nextMinify);
    if (parsed.commands.length > 0) {
      commitCommands(parsed.commands, precision, nextMinify);
    }
  };

  const activeHighlight = hoveredIndex ?? selectedIndex;
  const highlightedSegment =
    activeHighlight !== null ? analysis.segments[activeHighlight] : undefined;

  const span = Math.max(viewBox.width, viewBox.height, 10);
  const strokeUnit = span * 0.012;
  const anchorRadius = span * 0.018;
  const handleRadius = span * 0.013;

  const gridLines = useMemo(() => {
    const step = viewBox.gridStep;
    const xs: number[] = [];
    const ys: number[] = [];
    const padX = viewBox.width * 1.5;
    const padY = viewBox.height * 1.5;
    const startX = Math.floor((viewBox.x - padX) / step) * step;
    const endX = viewBox.x + viewBox.width + padX;
    for (let x = startX; x <= endX + step * 0.01; x += step) {
      xs.push(x);
      if (xs.length > 120) break;
    }
    const startY = Math.floor((viewBox.y - padY) / step) * step;
    const endY = viewBox.y + viewBox.height + padY;
    for (let y = startY; y <= endY + step * 0.01; y += step) {
      ys.push(y);
      if (ys.length > 120) break;
    }
    return {
      xs,
      ys,
      minX: startX,
      maxX: endX,
      minY: startY,
      maxY: endY,
    };
  }, [viewBox]);

  const viewBoxStr = code`${formatNum(viewBox.x, 2, false)} ${formatNum(viewBox.y, 2, false)} ${formatNum(viewBox.width, 2, false)} ${formatNum(viewBox.height, 2, false)}`;

  const pathFill =
    values.fillMode === 'solid'
      ? code`#2563eb`
      : values.fillMode === 'tint'
        ? code`rgba(37, 99, 235, 0.16)`
        : code`none`;
  const pathStroke = values.fillMode === 'solid' ? code`none` : code`#2563eb`;

  return (
    <ToolLayout>
      <div className="space-y-4">
        {/* Top bar: Presets + File import + Clear */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 inline-flex items-center gap-1 text-xs font-medium text-ink-soft">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              {s.presetsLabel}
            </span>
            {PRESETS.map((preset) => (
              <Button
                key={preset.id}
                size="sm"
                variant={activePreset === preset.id ? 'primary' : 'secondary'}
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept={code`.svg,image/svg+xml`}
              aria-label={s.openSvg}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadSvgFile(file);
                e.currentTarget.value = '';
              }}
            />
            <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              <FileUp className="h-3.5 w-3.5" aria-hidden />
              {s.openSvg}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!rawInput.trim()}
              onClick={() => {
                setRawInput('');
                setActivePreset(null);
                setSelectedIndex(null);
                setInfoNotice(null);
                setFileError(null);
              }}
            >
              {s.clear}
            </Button>
          </div>
        </div>

        {/* Main 2-column workspace */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left column: Interactive SVG Canvas + Transforms */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <Pane
              title={s.paneCanvas}
              actions={
                parsed.commands.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{s.statCommands(parsed.commands.length)}</Badge>
                    <Badge>
                      {s.statSize(
                        formatNum(analysis.bounds.width, 1, false),
                        formatNum(analysis.bounds.height, 1, false),
                      )}
                    </Badge>
                    <Badge>{s.statLength(formatNum(analysis.length, 1, false))}</Badge>
                  </div>
                ) : null
              }
            >
              {parsed.commands.length === 0 ? (
                <EmptyState title={s.emptyTitle}>{s.emptyBody}</EmptyState>
              ) : (
                <div className="space-y-3">
                  <div className="relative overflow-hidden rounded-xl border border-line bg-sunken">
                    <svg
                      ref={svgRef}
                      role="img"
                      aria-label={s.canvasAria}
                      viewBox={viewBoxStr}
                      className="h-[280px] w-full touch-none select-none sm:h-[360px]"
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      onLostPointerCapture={handlePointerUp}
                      onClick={() => setSelectedIndex(null)}
                    >
                      {values.showGrid ? (
                        <g aria-hidden="true">
                          {gridLines.xs.map((x) => {
                            const isOrigin = Math.abs(x) < viewBox.gridStep * 1e-4;
                            return (
                              <line
                                key={`gx-${x}`}
                                x1={x}
                                y1={gridLines.minY}
                                x2={x}
                                y2={gridLines.maxY}
                                stroke="currentColor"
                                strokeOpacity={isOrigin ? 0.28 : 0.1}
                                strokeWidth={isOrigin ? strokeUnit * 0.65 : strokeUnit * 0.35}
                              />
                            );
                          })}
                          {gridLines.ys.map((y) => {
                            const isOrigin = Math.abs(y) < viewBox.gridStep * 1e-4;
                            return (
                              <line
                                key={`gy-${y}`}
                                x1={gridLines.minX}
                                y1={y}
                                x2={gridLines.maxX}
                                y2={y}
                                stroke="currentColor"
                                strokeOpacity={isOrigin ? 0.28 : 0.1}
                                strokeWidth={isOrigin ? strokeUnit * 0.65 : strokeUnit * 0.35}
                              />
                            );
                          })}
                        </g>
                      ) : null}

                      {/* Main SVG Path */}
                      <path
                        d={formattedPath}
                        fill={pathFill}
                        stroke={pathStroke}
                        strokeWidth={strokeUnit * 1.35}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Highlighted command segment */}
                      {highlightedSegment ? (
                        <path
                          d={highlightedSegment.segmentD}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth={strokeUnit * 2.1}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      ) : null}

                      {/* Bézier control handles */}
                      {values.showHandles ? (
                        <g>
                          {analysis.handles.map((h) => {
                            const isActive = activeHighlight === h.commandIndex;
                            return (
                              <g
                                key={`h-${h.commandIndex}-${h.role}`}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => startDrag(e, h.commandIndex, h.role)}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <title>{s.dragHandleAria(h.commandIndex, h.role)}</title>
                                <line
                                  x1={h.anchor.x}
                                  y1={h.anchor.y}
                                  x2={h.handle.x}
                                  y2={h.handle.y}
                                  stroke={isActive ? '#f59e0b' : '#64748b'}
                                  strokeOpacity={isActive ? 0.9 : 0.55}
                                  strokeWidth={strokeUnit * 0.6}
                                  strokeDasharray={`${strokeUnit * 1.4} ${strokeUnit * 1.1}`}
                                  pointerEvents="none"
                                />
                                <circle
                                  cx={h.handle.x}
                                  cy={h.handle.y}
                                  r={handleRadius * 2.1}
                                  fill="transparent"
                                />
                                <circle
                                  cx={h.handle.x}
                                  cy={h.handle.y}
                                  r={handleRadius}
                                  fill="#ffffff"
                                  stroke={isActive ? '#d97706' : '#0ea5e9'}
                                  strokeWidth={strokeUnit * 0.7}
                                />
                              </g>
                            );
                          })}
                        </g>
                      ) : null}

                      {/* Anchor points */}
                      {values.showPoints ? (
                        <g>
                          {analysis.anchors.map((a) => {
                            const isActive = activeHighlight === a.commandIndex;
                            const isStart = a.type === 'M' || a.type === 'm';
                            return (
                              <g
                                key={`a-${a.commandIndex}`}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => startDrag(e, a.commandIndex, 'end')}
                                onPointerEnter={() => setHoveredIndex(a.commandIndex)}
                                onPointerLeave={() => setHoveredIndex(null)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedIndex(a.commandIndex);
                                }}
                              >
                                <title>{s.dragAnchorAria(a.commandIndex, a.type)}</title>
                                <circle
                                  cx={a.point.x}
                                  cy={a.point.y}
                                  r={anchorRadius * 2.2}
                                  fill="transparent"
                                />
                                {isActive ? (
                                  <circle
                                    cx={a.point.x}
                                    cy={a.point.y}
                                    r={anchorRadius * 1.65}
                                    fill="rgba(245, 158, 11, 0.25)"
                                    pointerEvents="none"
                                  />
                                ) : null}
                                <circle
                                  cx={a.point.x}
                                  cy={a.point.y}
                                  r={anchorRadius}
                                  fill={isActive ? '#f59e0b' : isStart ? '#10b981' : '#2563eb'}
                                  stroke="#ffffff"
                                  strokeWidth={strokeUnit * 0.65}
                                />
                              </g>
                            );
                          })}
                        </g>
                      ) : null}
                    </svg>
                  </div>

                  {/* Canvas controls */}
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <Toggle
                        label={s.showGrid}
                        checked={values.showGrid}
                        onChange={(v) => set('showGrid', v)}
                      />
                      <Toggle
                        label={s.showPoints}
                        checked={values.showPoints}
                        onChange={(v) => set('showPoints', v)}
                      />
                      <Toggle
                        label={s.showHandles}
                        checked={values.showHandles}
                        onChange={(v) => set('showHandles', v)}
                      />
                    </div>
                    <div className="w-40 max-w-full">
                      <Select
                        label={s.fillMode}
                        value={values.fillMode}
                        options={FILL_MODE_OPTIONS}
                        onChange={(v) => set('fillMode', v as FillMode)}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
                    <span>{s.canvasHint}</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {s.statViewBox(viewBoxStr)}
                    </span>
                  </div>
                </div>
              )}
            </Pane>

            {/* Transforms Pane */}
            <Pane title={s.paneTransforms}>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(toAbsolute(parsed.commands))}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
                    {s.toAbsolute}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(toRelative(parsed.commands))}
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
                    {s.toRelative}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(normalizePathToOrigin(parsed.commands))}
                  >
                    <Move className="h-3.5 w-3.5" aria-hidden />
                    {s.normalize}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(flipPath(parsed.commands, 'x'))}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden />
                    {s.flipX}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(flipPath(parsed.commands, 'y'))}
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" aria-hidden />
                    {s.flipY}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(scalePath(parsed.commands, 0.5))}
                  >
                    {s.scaleHalf}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={parsed.commands.length === 0}
                    onClick={() => commitCommands(scalePath(parsed.commands, 2))}
                  >
                    {s.scaleDouble}
                  </Button>
                </div>

                <div className="grid grid-cols-2 items-end gap-2 border-t border-line pt-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <NumberInput label={s.dx} value={shiftX} step={1} onChange={setShiftX} />
                  <NumberInput label={s.dy} value={shiftY} step={1} onChange={setShiftY} />
                  <NumberInput
                    label={s.scale}
                    value={scaleFactor}
                    step={0.1}
                    min={0.01}
                    max={100}
                    onChange={setScaleFactor}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={parsed.commands.length === 0}
                    onClick={applyCustomTransform}
                  >
                    {s.applyTransform}
                  </Button>
                </div>
              </div>
            </Pane>
          </div>

          {/* Right column: Path data + Command editor */}
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <Pane
              title={s.panePathData}
              actions={
                <div className="flex flex-wrap items-center gap-1.5">
                  <CopyButton text={formattedPath} label={s.copyPath} what={s.copyPathWhat} />
                  <CopyButton text={svgMarkup} label={s.copySvg} what={s.copySvgWhat} />
                  <DownloadButton
                    filename={s.svgFilename}
                    content={svgMarkup}
                    type={code`image/svg+xml`}
                    label={s.downloadSvg}
                    what={s.downloadSvgWhat}
                    variant="primary"
                  />
                </div>
              }
            >
              <div className="space-y-3">
                <TextArea
                  label={s.pathLabel}
                  value={rawInput}
                  onChange={handleRawChange}
                  placeholder={s.pathPlaceholder}
                  rows={4}
                  mono
                />

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="w-28">
                    <Select
                      label={s.precision}
                      value={values.precision}
                      options={PRECISION_OPTIONS}
                      onChange={handlePrecisionChange}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pb-1">
                    <Toggle
                      label={s.minify}
                      checked={values.minify}
                      onChange={handleMinifyChange}
                    />
                    <Badge tone="info">{s.statBytes(formattedBytes)}</Badge>
                  </div>
                </div>

                {infoNotice ? <Notice tone="info">{infoNotice}</Notice> : null}
                {fileError ? <Notice tone="warn">{fileError}</Notice> : null}
                {parsed.errors.length > 0 ? (
                  <Notice tone="warn" title={s.parseErrorsTitle}>
                    <ul className="list-disc pl-4 text-xs">
                      {parsed.errors.slice(0, 4).map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </Notice>
                ) : null}
              </div>
            </Pane>

            {/* Commands editor */}
            <Pane
              title={s.paneCommands}
              actions={
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => commitCommands(appendSampleCommand(parsed.commands, 'L'))}
                  >
                    {s.addLine}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => commitCommands(appendSampleCommand(parsed.commands, 'C'))}
                  >
                    {s.addCubic}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => commitCommands(appendSampleCommand(parsed.commands, 'Q'))}
                  >
                    {s.addQuad}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => commitCommands(appendSampleCommand(parsed.commands, 'Z'))}
                  >
                    {s.addClose}
                  </Button>
                </div>
              }
            >
              {parsed.commands.length === 0 ? (
                <p className="text-xs text-ink-soft">{s.emptyBody}</p>
              ) : (
                <div className="max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
                  {parsed.commands.map((cmd, idx) => {
                    const paramLabels = getParamLabels(cmd.type);
                    const isActive = activeHighlight === idx;
                    const isRel = isRelativeCommand(cmd.type);
                    const isClose = cmd.type === 'Z' || cmd.type === 'z';
                    return (
                      <div
                        key={idx}
                        onMouseEnter={() => setHoveredIndex(idx)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        onClick={() => setSelectedIndex(idx)}
                        className={`rounded-lg border p-2 transition-colors ${
                          isActive
                            ? 'border-accent bg-accent-soft/50'
                            : 'border-line bg-surface hover:bg-sunken/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-6 shrink-0 font-mono text-[11px] text-ink-faint tabular-nums">
                              {idx + 1}
                            </span>
                            <button
                              type="button"
                              title={s.toggleCase}
                              aria-label={s.toggleCase}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isClose) {
                                  commitCommands(toggleCommandCase(parsed.commands, idx));
                                }
                              }}
                              className={`inline-flex h-6 w-7 shrink-0 items-center justify-center rounded font-mono text-xs font-semibold ${
                                isRel ? 'bg-sunken text-ink' : 'bg-accent-soft text-accent-text'
                              }`}
                            >
                              {cmd.type}
                            </button>
                            <span className="truncate text-xs text-ink-soft">
                              {getCommandName(cmd.type)}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={s.deleteCommand}
                            title={s.deleteCommand}
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteCommand(idx);
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-faint hover:bg-sunken hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>

                        {paramLabels.length > 0 ? (
                          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {paramLabels.map((paramLabel, pIdx) => {
                              const isArcFlag =
                                (cmd.type === 'A' || cmd.type === 'a') &&
                                (pIdx === 3 || pIdx === 4);
                              const val = cmd.values[pIdx] ?? 0;

                              if (isArcFlag) {
                                return (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    aria-label={s.coordAria(cmd.type, paramLabel, idx)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateParamValue(idx, pIdx, val ? 0 : 1);
                                    }}
                                    className="flex min-h-6 items-center justify-between rounded border border-line bg-sunken px-2 py-1 font-mono text-xs text-ink"
                                  >
                                    <span className="text-[11px] text-ink-faint">{paramLabel}</span>
                                    <span className="font-semibold">{val ? 1 : 0}</span>
                                  </button>
                                );
                              }

                              return (
                                <label
                                  key={pIdx}
                                  className="flex min-w-0 items-center gap-1 rounded border border-line bg-sunken px-1.5 py-0.5 focus-within:border-accent"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                                    {paramLabel}
                                  </span>
                                  <input
                                    type="number"
                                    step="any"
                                    aria-label={s.coordAria(cmd.type, paramLabel, idx)}
                                    value={val}
                                    onChange={(e) => {
                                      const parsedVal = Number(e.target.value);
                                      if (Number.isFinite(parsedVal)) {
                                        updateParamValue(idx, pIdx, parsedVal);
                                      }
                                    }}
                                    className="min-h-6 w-full min-w-0 bg-transparent text-right font-mono text-xs text-ink tabular-nums focus:outline-none"
                                  />
                                </label>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </Pane>
          </div>
        </div>
      </div>
    </ToolLayout>
  );
}
