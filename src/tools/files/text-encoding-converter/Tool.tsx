'use client';

import { Binary, CheckCircle2, FileCode2, FileUp, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { code } from '@/lib/strings';
import {
  Badge,
  Button,
  CopyButton,
  DownloadButton,
  EmptyState,
  Notice,
  Pane,
  Segmented,
  Select,
  TextArea,
  ToolLayout,
  useFieldValues,
  useToolFileTarget,
} from '@/ui';
import {
  analyzeMojibake,
  analyzeTextStats,
  buildOutputFilename,
  buildSampleFile,
  decodeBytes,
  detectEncoding,
  encodeText,
  formatByteSize,
  formatHexPreview,
  MOJIBAKE_SAMPLES,
  type DetectedEncodingId,
  type EolStyle,
  type SampleSpec,
} from './logic';
import {
  FALLBACK_LABELS,
  fields,
  MODE_LABELS,
  SOURCE_ENCODING_LABELS,
  TARGET_ENCODING_LABELS,
  type FallbackStrategy,
  type SourceEncodingId,
  type TargetEncodingId,
  type ToolMode,
} from './options';
import { s } from './strings';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

const MODE_OPTIONS = (Object.keys(MODE_LABELS) as ToolMode[]).map((value) => ({
  value,
  label: MODE_LABELS[value],
}));

const TARGET_OPTIONS = (Object.keys(TARGET_ENCODING_LABELS) as TargetEncodingId[]).map((value) => ({
  value,
  label: TARGET_ENCODING_LABELS[value],
}));

const FALLBACK_OPTIONS = (Object.keys(FALLBACK_LABELS) as FallbackStrategy[]).map((value) => ({
  value,
  label: FALLBACK_LABELS[value],
}));

const DETECTED_LABELS: Record<DetectedEncodingId, string> = {
  'utf-8': s.encUtf8,
  'utf-16le': s.encUtf16le,
  'utf-16be': s.encUtf16be,
  'utf-32le': s.encUtf32leBom,
  'utf-32be': s.encUtf32beBom,
  'windows-1252': s.encWindows1252,
  'iso-8859-1': s.encIso88591,
  'iso-8859-15': s.encIso885915,
  'windows-1250': s.encWindows1250,
  'windows-1251': s.encWindows1251,
  'koi8-r': s.encKoi8r,
  shift_jis: s.encShiftJis,
  'euc-jp': s.encEucJp,
  gbk: s.encGbk,
  big5: s.encBig5,
  'euc-kr': s.encEucKr,
};

const SHORT_DETECTED_LABELS: Record<DetectedEncodingId, string> = {
  'utf-8': s.shortUtf8,
  'utf-16le': s.shortUtf16le,
  'utf-16be': s.shortUtf16be,
  'utf-32le': s.shortUtf32le,
  'utf-32be': s.shortUtf32be,
  'windows-1252': s.shortWindows1252,
  'iso-8859-1': s.shortIso88591,
  'iso-8859-15': s.shortIso885915,
  'windows-1250': s.shortWindows1250,
  'windows-1251': s.shortWindows1251,
  'koi8-r': s.shortKoi8r,
  shift_jis: s.shortShiftJis,
  'euc-jp': s.shortEucJp,
  gbk: s.shortGbk,
  big5: s.shortBig5,
  'euc-kr': s.shortEucKr,
};

function eolLabel(eol: EolStyle): string {
  switch (eol) {
    case 'lf':
      return s.eolLf;
    case 'crlf':
      return s.eolCrlf;
    case 'cr':
      return s.eolCr;
    case 'mixed':
      return s.eolMixed;
    default:
      return s.eolNone;
  }
}

function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="border-border-soft min-w-0 rounded-xl border bg-surface p-3.5">
      <div className="text-[11px] font-semibold tracking-wider text-ink-faint uppercase">
        {label}
      </div>
      <div className="mt-1 truncate text-base font-semibold tracking-tight text-ink tabular-nums sm:text-lg">
        {value}
      </div>
      <div className="mt-0.5 truncate text-xs text-ink-soft">{detail}</div>
    </div>
  );
}

function HexStrip({
  label,
  tokens,
  bomLength,
}: {
  label: string;
  tokens: string[];
  bomLength: number;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
        <span className="font-medium text-ink">{label}</span>
        {bomLength > 0 ? <Badge tone="info">{s.bomTag}</Badge> : null}
      </div>
      <div className="border-border-soft bg-surface-subtle flex flex-wrap gap-1 rounded-lg border p-2.5 font-mono text-[11px] leading-5">
        {tokens.map((hex, index) => (
          <span
            key={`${index}-${hex}`}
            className={
              index < bomLength
                ? 'text-accent-ink rounded bg-accent-soft px-1 font-semibold'
                : 'rounded px-1 text-ink-soft'
            }
          >
            {hex}
          </span>
        ))}
      </div>
    </div>
  );
}

const DEFAULT_SAMPLE = buildSampleFile('win1252');

export default function TextEncodingConverterTool() {
  const { values, set } = useFieldValues(fields);
  const [sampleId, setSampleId] = useState<SampleSpec['id'] | null>('win1252');
  const [filename, setFilename] = useState<string>(DEFAULT_SAMPLE.filename);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(DEFAULT_SAMPLE.bytes);
  const [fileError, setFileError] = useState<string | null>(null);
  const [mojibakeInput, setMojibakeInput] = useState<string>(MOJIBAKE_SAMPLES.cp1252);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const loadTokenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFile = async (file: File) => {
    const token = ++loadTokenRef.current;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(s.fileTooLarge);
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      if (!mountedRef.current || loadTokenRef.current !== token) return;
      setRawBytes(new Uint8Array(buffer));
      setFilename(file.name);
      setSampleId(null);
      set('sourceEncoding', 'auto');
      set('mode', 'convert');
    } catch {
      if (!mountedRef.current || loadTokenRef.current !== token) return;
      setFileError(s.fileReadFailed);
    }
  };

  useToolFileTarget({
    receive: (files) => {
      const first = files[0];
      if (first) void loadFile(first);
    },
  });

  const handleLoadSample = (id: SampleSpec['id']) => {
    loadTokenRef.current += 1;
    const sample = buildSampleFile(id);
    setFileError(null);
    setRawBytes(sample.bytes);
    setFilename(sample.filename);
    setSampleId(id);
    set('sourceEncoding', 'auto');
  };

  const detection = useMemo(() => (rawBytes ? detectEncoding(rawBytes) : null), [rawBytes]);

  const effectiveSource: DetectedEncodingId = useMemo(() => {
    if (values.sourceEncoding !== 'auto') return values.sourceEncoding;
    return detection?.encoding ?? 'utf-8';
  }, [values.sourceEncoding, detection]);

  const decoded = useMemo(() => {
    if (!rawBytes) return null;
    return decodeBytes(rawBytes, effectiveSource);
  }, [rawBytes, effectiveSource]);

  const encoded = useMemo(() => {
    if (!decoded) return null;
    return encodeText(decoded.text, values.targetEncoding, values.fallback);
  }, [decoded, values.targetEncoding, values.fallback]);

  const stats = useMemo(() => (decoded ? analyzeTextStats(decoded.text) : null), [decoded]);

  const sourceHex = useMemo(() => (rawBytes ? formatHexPreview(rawBytes, 64) : []), [rawBytes]);
  const targetHex = useMemo(() => (encoded ? formatHexPreview(encoded.bytes, 64) : []), [encoded]);

  const sourceSelectOptions = useMemo(() => {
    const detectedName = detection
      ? detection.isPureAscii
        ? s.encAscii
        : DETECTED_LABELS[detection.encoding]
      : s.encUtf8;
    return (Object.keys(SOURCE_ENCODING_LABELS) as SourceEncodingId[]).map((value) => ({
      value,
      label: value === 'auto' ? s.autoOption(detectedName) : SOURCE_ENCODING_LABELS[value],
    }));
  }, [detection]);

  const outputFilename = useMemo(
    () => buildOutputFilename(filename, values.targetEncoding),
    [filename, values.targetEncoding],
  );

  const isLossyTarget =
    values.targetEncoding !== 'utf-8' &&
    values.targetEncoding !== 'utf-8-bom' &&
    values.targetEncoding !== 'utf-16le' &&
    values.targetEncoding !== 'utf-16le-bom' &&
    values.targetEncoding !== 'utf-16be' &&
    values.targetEncoding !== 'utf-16be-bom' &&
    values.targetEncoding !== 'utf-32le-bom' &&
    values.targetEncoding !== 'utf-32be-bom';

  const mojibakeCandidates = useMemo(() => analyzeMojibake(mojibakeInput), [mojibakeInput]);

  const activeMojibake = useMemo(() => {
    if (mojibakeCandidates.length === 0) return null;
    const picked = mojibakeCandidates.find((c) => c.id === selectedCandidateId);
    return picked ?? mojibakeCandidates[0];
  }, [mojibakeCandidates, selectedCandidateId]);

  return (
    <ToolLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={s.modeLabel}
            options={MODE_OPTIONS}
            value={values.mode}
            onChange={(mode) => set('mode', mode as ToolMode)}
          />
          {values.mode === 'convert' && rawBytes ? (
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
              <span>{s.dropHint}</span>
              <span className="max-w-[200px] truncate font-mono font-medium text-ink">
                {filename}
              </span>
            </div>
          ) : null}
        </div>

        {values.mode === 'convert' ? (
          <div className="space-y-4">
            {/* Summary KPIs */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label={s.statDetected}
                value={
                  detection
                    ? detection.isPureAscii
                      ? s.shortAscii
                      : SHORT_DETECTED_LABELS[detection.encoding]
                    : s.statNone
                }
                detail={detection ? s.statConfidence(detection.confidence) : s.statNone}
              />
              <StatCard
                label={s.statBom}
                value={
                  detection && detection.bom.kind !== 'none'
                    ? SHORT_DETECTED_LABELS[detection.bom.kind]
                    : s.statBomNone
                }
                detail={
                  detection && detection.bom.kind !== 'none'
                    ? s.statBomDetail(detection.bom.hex)
                    : s.statBomClean
                }
              />
              <StatCard
                label={s.statSize}
                value={rawBytes ? formatByteSize(rawBytes.length) : s.statNone}
                detail={
                  rawBytes && encoded
                    ? s.statSizeDetail(encoded.bytes.length, encoded.bytes.length - rawBytes.length)
                    : s.statNone
                }
              />
              <StatCard
                label={s.statChanges}
                value={
                  encoded
                    ? encoded.unmappableCount === 0
                      ? s.statChangesClean
                      : s.statChangesLossy(encoded.unmappableCount)
                    : s.statNone
                }
                detail={stats ? s.statChangesDetail(stats.lines, eolLabel(stats.eol)) : s.statNone}
              />
            </div>

            {fileError ? <Notice tone="danger">{fileError}</Notice> : null}

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left pane: source file + encoding controls */}
              <div className="min-w-0 space-y-4 lg:col-span-5">
                <Pane
                  title={s.sourcePane}
                  actions={
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="sr-only"
                        aria-label={s.uploadFileHint}
                        onChange={(event) => {
                          const f = event.target.files?.[0];
                          if (f) void loadFile(f);
                          event.target.value = '';
                        }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <FileUp className="h-3.5 w-3.5" aria-hidden />
                        {s.uploadFile}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!rawBytes}
                        onClick={() => {
                          loadTokenRef.current += 1;
                          setRawBytes(null);
                          setSampleId(null);
                          setFileError(null);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        {s.clear}
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-4">
                    {/* Sample pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-ink-soft">{s.samplesLabel}</span>
                      {(
                        [
                          ['win1252', s.sampleWin1252],
                          ['utf16', s.sampleUtf16],
                          ['shiftjis', s.sampleShiftJis],
                        ] as const
                      ).map(([id, label]) => (
                        <Button
                          key={id}
                          size="sm"
                          variant={sampleId === id ? 'secondary' : 'ghost'}
                          onClick={() => handleLoadSample(id)}
                        >
                          {sampleId === id ? (
                            <Sparkles className="h-3 w-3 text-accent" aria-hidden />
                          ) : null}
                          {label}
                        </Button>
                      ))}
                    </div>

                    {/* Encoding pickers */}
                    <div className="space-y-3">
                      <Select
                        label={s.sourceEncodingLabel}
                        options={sourceSelectOptions}
                        value={values.sourceEncoding}
                        onChange={(v) => set('sourceEncoding', v)}
                      />

                      <Select
                        label={s.targetEncodingLabel}
                        options={TARGET_OPTIONS}
                        value={values.targetEncoding}
                        onChange={(v) => set('targetEncoding', v)}
                      />

                      {isLossyTarget ? (
                        <Select
                          label={s.fallbackLabel}
                          options={FALLBACK_OPTIONS}
                          value={values.fallback}
                          onChange={(v) => set('fallback', v)}
                        />
                      ) : null}
                    </div>

                    {/* Ranked detection candidates */}
                    {detection && detection.candidates.length > 0 ? (
                      <div className="border-border-soft space-y-2 border-t pt-3">
                        <div className="text-xs font-medium text-ink-soft">
                          {s.candidatesHeading}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {detection.candidates.map((cand) => (
                            <button
                              key={cand.encoding}
                              type="button"
                              onClick={() => set('sourceEncoding', cand.encoding)}
                              className="border-border-soft bg-surface-subtle inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-ink transition hover:border-accent"
                            >
                              <span>{SHORT_DETECTED_LABELS[cand.encoding]}</span>
                              <span className="font-mono text-[11px] text-ink-soft tabular-nums">
                                {code`${cand.confidence}%`}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </Pane>
              </div>

              {/* Right column: decoded text preview + hex byte comparison */}
              <div className="min-w-0 space-y-4 lg:col-span-7">
                <Pane
                  title={s.previewPane}
                  actions={
                    decoded && encoded ? (
                      <div className="flex items-center gap-1.5">
                        <CopyButton text={decoded.text} label={s.copy} what={s.copyTextWhat} />
                        <DownloadButton
                          filename={outputFilename}
                          content={() => new Blob([new Uint8Array(encoded.bytes)])}
                          type="application/octet-stream"
                          label={s.download}
                          what={s.downloadWhat(outputFilename)}
                          variant="primary"
                        />
                      </div>
                    ) : null
                  }
                >
                  {decoded && encoded ? (
                    <div className="space-y-3">
                      {decoded.hadInvalidBytes ? (
                        <Notice tone="warn">{s.decodeError}</Notice>
                      ) : null}

                      {encoded.unmappableCount > 0 ? (
                        <Notice tone="warn">
                          {s.unmappableWarning(
                            encoded.unmappableCount,
                            TARGET_ENCODING_LABELS[values.targetEncoding],
                          )}
                        </Notice>
                      ) : null}

                      <pre className="border-border-soft bg-surface-subtle max-h-[420px] overflow-auto rounded-lg border p-3.5 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-ink">
                        {decoded.text}
                      </pre>
                    </div>
                  ) : (
                    <EmptyState
                      icon={<FileCode2 className="h-8 w-8 text-ink-faint" />}
                      title={s.emptyTitle}
                    >
                      {s.emptyText}
                    </EmptyState>
                  )}
                </Pane>

                {/* Hex byte comparison */}
                {rawBytes && encoded ? (
                  <Pane
                    title={s.hexPane}
                    actions={<Binary className="h-4 w-4 text-ink-faint" aria-hidden />}
                  >
                    <div className="space-y-3">
                      <HexStrip
                        label={s.sourceBytesLabel}
                        tokens={sourceHex}
                        bomLength={detection?.bom.length ?? 0}
                      />
                      <HexStrip
                        label={s.targetBytesLabel}
                        tokens={targetHex}
                        bomLength={encoded.bomLength}
                      />
                    </div>
                  </Pane>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          /* Fix Mojibake mode */
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-6">
              <Pane
                title={s.mojibakeInputPane}
                actions={
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!mojibakeInput}
                    onClick={() => {
                      setMojibakeInput('');
                      setSelectedCandidateId(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    {s.clear}
                  </Button>
                }
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-ink-soft">{s.samplesLabel}</span>
                    <Button
                      size="sm"
                      variant={mojibakeInput === MOJIBAKE_SAMPLES.cp1252 ? 'secondary' : 'ghost'}
                      onClick={() => {
                        setMojibakeInput(MOJIBAKE_SAMPLES.cp1252);
                        setSelectedCandidateId(null);
                      }}
                    >
                      {s.mojibakeSampleCp1252}
                    </Button>
                    <Button
                      size="sm"
                      variant={
                        mojibakeInput === MOJIBAKE_SAMPLES.doubleUtf8 ? 'secondary' : 'ghost'
                      }
                      onClick={() => {
                        setMojibakeInput(MOJIBAKE_SAMPLES.doubleUtf8);
                        setSelectedCandidateId(null);
                      }}
                    >
                      {s.mojibakeSampleDouble}
                    </Button>
                    <Button
                      size="sm"
                      variant={mojibakeInput === MOJIBAKE_SAMPLES.cyrillic ? 'secondary' : 'ghost'}
                      onClick={() => {
                        setMojibakeInput(MOJIBAKE_SAMPLES.cyrillic);
                        setSelectedCandidateId(null);
                      }}
                    >
                      {s.mojibakeSampleCyrillic}
                    </Button>
                  </div>

                  <TextArea
                    label={s.mojibakeLabel}
                    placeholder={s.mojibakePlaceholder}
                    value={mojibakeInput}
                    onChange={(v) => {
                      setMojibakeInput(v);
                      setSelectedCandidateId(null);
                    }}
                    rows={8}
                    mono
                  />
                </div>
              </Pane>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <Pane
                title={s.mojibakeOutputPane}
                actions={
                  activeMojibake ? (
                    <div className="flex items-center gap-1.5">
                      <CopyButton
                        text={activeMojibake.repaired}
                        label={s.copy}
                        what={s.copyFixedWhat}
                      />
                      <DownloadButton
                        filename={s.mojibakeFilename}
                        content={activeMojibake.repaired}
                        type="text/plain;charset=utf-8"
                        label={s.download}
                        what={s.downloadWhat(s.mojibakeFilename)}
                        variant="primary"
                      />
                    </div>
                  ) : null
                }
              >
                {activeMojibake ? (
                  <div className="space-y-3">
                    <div className="border-border-soft bg-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5 font-medium text-ink">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                        <span>{s.mojibakeFixedBanner(activeMojibake.label)}</span>
                      </div>
                      <Badge tone="ok">{s.mojibakeScoreLabel(activeMojibake.sequencesFixed)}</Badge>
                    </div>

                    {mojibakeCandidates.length > 1 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-ink-soft">
                          {s.mojibakeCandidateLabel}
                        </span>
                        {mojibakeCandidates.map((cand, index) => (
                          <Button
                            key={cand.id}
                            size="sm"
                            variant={activeMojibake.id === cand.id ? 'secondary' : 'ghost'}
                            onClick={() => setSelectedCandidateId(cand.id)}
                          >
                            {cand.label}
                            {index === 0 ? <Badge tone="info">{s.mojibakeBestBadge}</Badge> : null}
                          </Button>
                        ))}
                      </div>
                    ) : null}

                    <pre className="border-border-soft bg-surface-subtle max-h-[340px] overflow-auto rounded-lg border p-3.5 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-ink">
                      {activeMojibake.repaired}
                    </pre>
                  </div>
                ) : (
                  <EmptyState
                    icon={<CheckCircle2 className="h-8 w-8 text-ink-faint" />}
                    title={s.mojibakeNoIssueTitle}
                  >
                    {s.mojibakeNoIssueText}
                  </EmptyState>
                )}
              </Pane>
            </div>
          </div>
        )}

        <Notice tone="info">{s.privacyNotice}</Notice>
      </div>
    </ToolLayout>
  );
}
