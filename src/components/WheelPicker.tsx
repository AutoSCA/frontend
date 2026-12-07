import { useEffect, useMemo, useRef } from 'react';
import { useI18n } from '../context/I18nContext';

const WHEEL_ITEM_H = 36;
const HOURS_12 = Array.from({ length: 12 }, (_, idx) => idx + 1);

function splitScheduleTime(time24: number): { period: 0 | 1; hour12: number } {
  const n = Math.max(1, Math.min(24, Math.round(Number(time24) || 9)));
  if (n === 24) return { period: 0, hour12: 12 };
  if (n < 12) return { period: 0, hour12: n };
  if (n === 12) return { period: 1, hour12: 12 };
  return { period: 1, hour12: n - 12 };
}

function combineScheduleTime(period: number, hour12: number): number {
  if (period === 0) return hour12 === 12 ? 24 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

interface WheelColumnProps {
  id: string;
  items: Array<{ value: number; label: string }>;
  value: number;
  resetSignal: number;
  onChange: (nextVal: number) => void;
}

function WheelColumn({ id, items, value, resetSignal, onChange }: WheelColumnProps) {
  const colRef = useRef<HTMLDivElement | null>(null);
  const wheelTargetRef = useRef<number | null>(null);
  const wheelResetTimerRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const selectedIdx = Math.max(
    0,
    items.findIndex((item) => item.value === value)
  );

  // Sync instant scroll position whenever modal opens/resets
  useEffect(() => {
    const col = colRef.current;
    if (!col) return;
    wheelTargetRef.current = null;
    col.scrollTop = selectedIdx * WHEEL_ITEM_H;
  }, [resetSignal]);

  // Attach non-passive wheel listener for precise single-step snapping
  useEffect(() => {
    const col = colRef.current;
    if (!col) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!items.length) return;
      const currentIdx =
        wheelTargetRef.current !== null ? wheelTargetRef.current : Math.round(col.scrollTop / WHEEL_ITEM_H);
      const dir = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(items.length - 1, currentIdx + dir));
      wheelTargetRef.current = nextIdx;
      if (wheelResetTimerRef.current !== null) window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelTargetRef.current = null;
      }, 180);
      onChangeRef.current(items[nextIdx].value);
      col.scrollTo({ top: nextIdx * WHEEL_ITEM_H, behavior: 'smooth' });
    };

    col.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      col.removeEventListener('wheel', onWheel);
      if (wheelResetTimerRef.current !== null) window.clearTimeout(wheelResetTimerRef.current);
    };
  }, [items]);

  const handleScroll = () => {
    const col = colRef.current;
    if (!col || !items.length) return;
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(col.scrollTop / WHEEL_ITEM_H)));
    const nextVal = items[idx]?.value;
    if (nextVal !== undefined && nextVal !== value) {
      onChange(nextVal);
    }
  };

  return (
    <div ref={colRef} className="cf-wheel-column" id={id} onScroll={handleScroll}>
      {items.map((item, idx) => {
        const dist = Math.abs(idx - selectedIdx);
        const cls = `cf-wheel-item${dist === 0 ? ' is-selected' : dist === 1 ? ' is-near' : ''}`;
        return (
          <div
            key={item.value}
            className={cls}
            onClick={() => {
              onChange(item.value);
              colRef.current?.scrollTo({ top: idx * WHEEL_ITEM_H, behavior: 'smooth' });
            }}
          >
            {item.label}
          </div>
        );
      })}
    </div>
  );
}

interface WheelPickerProps {
  day: number;
  time: number;
  resetSignal: number;
  onDayChange: (day: number) => void;
  onTimeChange: (time: number) => void;
}

export function WheelPicker({ day, time, resetSignal, onDayChange, onTimeChange }: WheelPickerProps) {
  const { messages, t } = useI18n();
  const { period, hour12 } = splitScheduleTime(time);

  const dayItems = useMemo(
    () => messages.scheduler.days.map((label, idx) => ({ value: idx, label })),
    [messages.scheduler.days]
  );
  const periodItems = useMemo(
    () => [
      { value: 0, label: t('scheduler.periodAm') },
      { value: 1, label: t('scheduler.periodPm') },
    ],
    [t]
  );
  const hourItems = useMemo(
    () => HOURS_12.map((h) => ({ value: h, label: t('scheduler.hourUnit', { hour: h }) })),
    [t]
  );

  return (
    <div className="cf-wheel-picker">
      <div className="cf-wheel-highlight" aria-hidden="true" />
      <WheelColumn
        id="wheelDayCol"
        items={dayItems}
        value={day}
        resetSignal={resetSignal}
        onChange={onDayChange}
      />
      <WheelColumn
        id="wheelPeriodCol"
        items={periodItems}
        value={period}
        resetSignal={resetSignal}
        onChange={(nextPeriod) => onTimeChange(combineScheduleTime(nextPeriod, hour12))}
      />
      <WheelColumn
        id="wheelTimeCol"
        items={hourItems}
        value={hour12}
        resetSignal={resetSignal}
        onChange={(nextHour12) => onTimeChange(combineScheduleTime(period, nextHour12))}
      />
    </div>
  );
}
