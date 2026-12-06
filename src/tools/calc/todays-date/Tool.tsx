'use client';

import { useEffect, useMemo, useState } from 'react';
import { Pane, Readout, ToolLayout } from '@/ui';
import { dayKey, msUntilNextDay, todayFacts, todayReadout } from './logic';
import { s } from './strings';

/*
 * The tool takes no input, so it is a readout composed from the kit. It wakes at local
 * midnight, and also checks every half minute and whenever the tab comes back into view:
 * background tabs have their timers held back, and the device clock or time zone can change.
 */

const CHECK_EVERY_MS = 30_000;

function useDeviceDay(): number {
  const [day, setDay] = useState(() => ({ at: Date.now(), key: dayKey() }));
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;
    const check = () => {
      const at = Date.now();
      const key = dayKey(at);
      setDay((previous) => (previous.key === key ? previous : { at, key }));
    };
    const scheduleMidnight = () => {
      clearTimeout(midnight);
      midnight = setTimeout(() => {
        check();
        scheduleMidnight();
      }, msUntilNextDay() + 50);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        check();
        scheduleMidnight();
      }
    };
    scheduleMidnight();
    const interval = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearTimeout(midnight);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);
  return day.at;
}

export default function TodaysDate() {
  const now = useDeviceDay();
  const readout = useMemo(() => todayReadout(todayFacts(now)), [now]);
  return (
    <ToolLayout>
      <Pane title={s.title}>
        <Readout data={readout} />
      </Pane>
    </ToolLayout>
  );
}
