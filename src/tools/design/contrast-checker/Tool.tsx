'use client';

import { ArrowUpDown } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { loadParseCssColor } from '@/engines/css-color';
import { ToolError } from '@/lib/errors';
import { CalculatorShell } from '@/shells';
import { Button, ErrorNotice } from '@/ui';
import { contrastReadout, inputsNeedFullParser, previewColors, type ColorParser } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

let cachedFullParser: ColorParser | null = null;
let loadingFullParser: Promise<ColorParser> | null = null;

function loadFullColorParser(): Promise<ColorParser> {
  if (cachedFullParser) return Promise.resolve(cachedFullParser);
  if (!loadingFullParser) {
    loadingFullParser = loadParseCssColor()
      .then((parser) => {
        cachedFullParser = parser;
        return parser;
      })
      .finally(() => {
        loadingFullParser = null;
      });
  }
  return loadingFullParser;
}

function LoadFullColorParser({
  attempt,
  onLoaded,
  onFailed,
}: {
  attempt: number;
  onLoaded: (parser: ColorParser) => void;
  onFailed: () => void;
}) {
  useEffect(() => {
    let active = true;
    void loadFullColorParser()
      .then((parser) => {
        if (active) onLoaded(parser);
      })
      .catch(() => {
        if (active) onFailed();
      });
    return () => {
      active = false;
    };
  }, [attempt, onLoaded, onFailed]);
  return null;
}

function Picker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (hex: string) => void;
}) {
  return (
    <input
      type="color"
      aria-label={label}
      value={value ?? '#000000'}
      onChange={(event) => onChange(event.target.value)}
      className="size-11 shrink-0 cursor-pointer rounded-md border border-field bg-surface p-0.5"
    />
  );
}

export default function ContrastChecker() {
  const [fullParser, setFullParser] = useState<ColorParser | null>(() => cachedFullParser);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const handleParserLoaded = useCallback((parser: ColorParser) => {
    setFullParser(() => parser);
    setLoadFailed(false);
  }, []);

  const handleParserFailed = useCallback(() => {
    setLoadFailed(true);
  }, []);

  const handleRetry = useCallback(() => {
    setLoadFailed(false);
    setLoadAttempt((count) => count + 1);
  }, []);

  const compute = useCallback(
    (values: Inputs) => {
      if (!fullParser && inputsNeedFullParser(values)) {
        return { sections: [] };
      }
      return contrastReadout(values, fullParser ?? undefined);
    },
    [fullParser],
  );

  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.colors}
      resultTitle={s.result}
      compute={compute}
      formExtra={({ values, patch, set }) => {
        const needsFull = !fullParser && inputsNeedFullParser(values);
        const colors = needsFull ? null : previewColors(values, fullParser ?? undefined);
        return (
          <div className="flex flex-wrap items-center gap-3">
            {needsFull && !loadFailed ? (
              <LoadFullColorParser
                attempt={loadAttempt}
                onLoaded={handleParserLoaded}
                onFailed={handleParserFailed}
              />
            ) : null}
            <Picker label={s.pickText} value={colors?.text} onChange={(hex) => set('text', hex)} />
            <Picker
              label={s.pickBackground}
              value={colors?.background}
              onChange={(hex) => set('background', hex)}
            />
            <Button
              icon={<ArrowUpDown aria-hidden="true" />}
              onClick={() => patch({ text: values.background, background: values.text })}
            >
              {s.swap}
            </Button>
          </div>
        );
      }}
      resultExtra={(values) => {
        if (!fullParser && inputsNeedFullParser(values)) {
          if (!loadFailed) return null;
          return (
            <ErrorNotice
              error={
                new ToolError(s.parserLoadFailed, {
                  detail: s.parserLoadFailedDetail,
                  retry: true,
                })
              }
              onRetry={handleRetry}
            />
          );
        }
        const colors = previewColors(values, fullParser ?? undefined);
        if (!colors) return null;
        // The two colors are the data being checked, so they are inline styles.
        return (
          <figure
            aria-label={s.previewOf(colors.text, colors.background)}
            className="mt-4 overflow-hidden rounded-md border border-line"
          >
            <figcaption className="label-caps border-b border-line bg-sunken px-3 py-1.5 text-ink-soft">
              {s.preview}
            </figcaption>
            <div
              className="flex flex-col gap-2 p-4"
              style={{ color: colors.text, background: colors.background }}
            >
              <p className="text-2xl">{s.sampleLarge}</p>
              <p className="text-base">{s.sampleNormal}</p>
            </div>
          </figure>
        );
      }}
    />
  );
}
