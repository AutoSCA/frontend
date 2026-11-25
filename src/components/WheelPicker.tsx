import { useEffect, useMemo, useRef } from 'react';
import { useI18n } from '../context/I18nContext';
import { formatScheduleTime } from '../utils/format';

const WHEEL_ITEM_H = 36;
const HOURS = Array.from({ length: 24 }, (_, idx) => idx + 1);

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
  const selectedIdx = Math.max(
    0,
    items.findIndex((item) => item.value === value)
  );

  // Sync instant scroll position whenever modal opens/resets
  useEffect(() => {
    const col = colRef.current;
    if (!col) return;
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
      onChange(items[nextIdx].value);
      col.scrollTo({ top: nextIdx * WHEEL_ITEM_H, behavior: 'smooth' });
    };

    col.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      col.removeEventListener('wheel', onWheel);
      if (wheelResetTimerRef.current !== null) window.clearTimeout(wheelResetTimerRef.current);
    };
  }, [items, onChange]);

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

const TIME_ITEMS = HOURS.map((h) => ({ value: h, label: formatScheduleTime(h) }));

export function WheelPicker({ day, time, resetSignal, onDayChange, onTimeChange }: WheelPickerProps) {
  const { messages, t } = useI18n();
  const dayItems = useMemo(
    () => messages.scheduler.days.map((label, idx) => ({ value: idx, label })),
    [messages.scheduler.days]
  );

  return (
    <div className="cf-wheel-picker" aria-label={t('scheduler.wheelPickerAria')}>
      <div className="cf-wheel-highlight" aria-hidden="true" />
      <WheelColumn
        id="wheelDayCol"
        items={dayItems}
        value={day}
        resetSignal={resetSignal}
        onChange={onDayChange}
      />
      <WheelColumn
        id="wheelTimeCol"
        items={TIME_ITEMS}
        value={time}
        resetSignal={resetSignal}
        onChange={onTimeChange}
      />
    </div>
  );
}
