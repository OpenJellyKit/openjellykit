'use client';

import { Moon, RotateCcw, Sun, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { localZone, supportedZones, zoneLabel } from '@/engines/time-zones';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Notice,
  Pane,
  Select,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  addZone,
  clockFace,
  createSeasonCache,
  parseZoneList,
  removeZone,
  serializeZoneList,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const ZONE_OPTIONS = supportedZones().map((zone) => ({ value: zone, label: zoneLabel(zone) }));
const viewerZone = localZone();
const seasonOf = createSeasonCache();

function useSecondTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Wake just after each whole second so every clock flips together.
    const schedule = () => {
      timer = setTimeout(
        () => {
          setNow(Date.now());
          schedule();
        },
        1000 - (Date.now() % 1000) + 5,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  return now;
}

function Clock({ zone, now, onRemove }: { zone: string; now: number; onRemove?: () => void }) {
  const face = clockFace(zone, now, viewerZone);
  const season = seasonOf(zone, now);
  const period = face.daytime ? s.day : s.night;
  return (
    <li className="relative rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-medium text-ink">{onRemove ? face.city : s.yourTime}</h3>
          <p className="truncate text-xs text-ink-faint">{onRemove ? zone : face.city}</p>
        </div>
        {onRemove ? (
          <IconButton
            size="sm"
            variant="ghost"
            label={s.remove(face.city)}
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={onRemove}
          />
        ) : null}
      </div>
      <p className="mt-2 text-3xl font-semibold text-ink tabular">{face.time}</p>
      <p className="mt-1 text-sm text-ink-soft">
        {face.relation} · {face.date}
      </p>
      {season.name ? <p className="mt-1 text-sm text-ink">{season.name}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
        <span className="inline-flex items-center gap-1" title={s.dayHint}>
          {face.daytime ? (
            <Sun aria-hidden="true" className="size-4 text-warn" />
          ) : (
            <Moon aria-hidden="true" className="size-4 text-accent-text" />
          )}
          {period}
        </span>
        <span className="tabular">{face.offset}</span>
        {onRemove ? <span>{face.difference}</span> : null}
      </div>
      <p className="mt-2 text-xs text-ink-soft">{season.daylight}</p>
    </li>
  );
}

export default function WorldClock() {
  const { values, set, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const zones = useMemo(() => parseZoneList(values.zones), [values.zones]);
  const [choice, setChoice] = useState(ZONE_OPTIONS[0]?.value ?? 'UTC');
  const [refusal, setRefusal] = useState<string | undefined>();
  const now = useSecondTick();

  function add() {
    const result = addZone(zones, choice);
    setRefusal(result.refusal);
    set('zones', serializeZoneList(result.zones));
  }

  return (
    <ToolLayout>
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <Select label={s.zone} value={choice} onChange={setChoice} options={ZONE_OPTIONS} />
          </div>
          <Button variant="primary" onClick={add}>
            {s.add}
          </Button>
          <Button
            variant="ghost"
            icon={<RotateCcw aria-hidden="true" className="size-4" />}
            disabled={pristine}
            onClick={() => {
              setRefusal(undefined);
              reset();
            }}
          >
            {s.reset}
          </Button>
        </div>
        {refusal ? (
          <Notice tone="warn" role="status" className="mt-3">
            {refusal}
          </Notice>
        ) : null}
      </Card>
      <Pane title={s.clocksTitle}>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Clock zone={viewerZone} now={now} />
          {zones.map((zone) => (
            <Clock
              key={zone}
              zone={zone}
              now={now}
              onRemove={() => {
                setRefusal(undefined);
                set('zones', serializeZoneList(removeZone(zones, zone)));
              }}
            />
          ))}
        </ul>
        {zones.length === 0 ? (
          <EmptyState className="mt-3" title={s.empty}>
            {s.emptyHint}
          </EmptyState>
        ) : null}
        <p className="mt-3 text-xs text-ink-faint">{s.dayHint}</p>
      </Pane>
    </ToolLayout>
  );
}
