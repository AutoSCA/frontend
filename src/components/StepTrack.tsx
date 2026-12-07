import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../context/I18nContext';
import type { StatusInfo } from '../types';

function StatusDescContent({ info }: { info: StatusInfo }) {
  const desc = String(info.desc || '');
  if (info.group !== 'running') return <>{desc}</>;
  if (/\.{3}$/.test(desc)) {
    const text = desc.replace(/\.{3}$/, '');
    return (
      <>
        <span className="cf-status-shimmer">{text}</span>
        <span className="cf-loading-dots" aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </>
    );
  }
  return <span className="cf-status-shimmer">{desc}</span>;
}

interface SlotItem {
  id: number;
  info: StatusInfo;
  phase: 'enter' | 'active' | 'leave';
}

export function StatusTextSlot({ info }: { info: StatusInfo }) {
  const [slots, setSlots] = useState<SlotItem[]>([{ id: 1, info, phase: 'active' }]);
  const seqRef = useRef(1);
  const statusKey = `${info.group}:${info.code}:${info.desc}`;
  const prevKeyRef = useRef(statusKey);
  const latestInfoRef = useRef(info);
  latestInfoRef.current = info;

  useEffect(() => {
    if (statusKey === prevKeyRef.current) return;
    prevKeyRef.current = statusKey;

    const nextInfo = latestInfoRef.current;
    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    const nextId = ++seqRef.current;

    if (reducedMotion) {
      setSlots([{ id: nextId, info: nextInfo, phase: 'active' }]);
      return;
    }

    setSlots((prev) => {
      const active = prev.find((s) => s.phase === 'active');
      const leaving = active ? [{ ...active, phase: 'leave' as const }] : [];
      return [...leaving, { id: nextId, info: nextInfo, phase: 'enter' }];
    });

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled || seqRef.current !== nextId) return;
        setSlots((prev) =>
          prev.map((s) => (s.id === nextId && s.phase === 'enter' ? { ...s, phase: 'active' } : s))
        );
      });
    });

    const cleanup = window.setTimeout(() => {
      if (cancelled || seqRef.current !== nextId) return;
      setSlots((prev) => {
        const current = prev.find((s) => s.id === nextId);
        return current
          ? [{ ...current, phase: 'active' }]
          : [{ id: nextId, info: nextInfo, phase: 'active' }];
      });
    }, 280);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(cleanup);
    };
  }, [statusKey]);

  return (
    <div className="cf-status-text-slot">
      {slots.map((slot) => (
        <span
          key={slot.id}
          className={`cf-status-text-item${
            slot.phase === 'enter' ? ' is-enter' : slot.phase === 'leave' ? ' is-leave' : ''
          }`}
        >
          <StatusDescContent info={slot.info} />
        </span>
      ))}
    </div>
  );
}

const DEFAULT_TOTAL_STEPS = 7;

interface StepTrackProps {
  info: StatusInfo;
  percent?: number;
  trackTitle?: string;
}

export function StepTrack({ info, percent, trackTitle: customTitle }: StepTrackProps) {
  const { messages } = useI18n();
  const stepShortTitles = messages.sandbox.stepShortTitles as Record<number, string>;
  const stepNames = messages.sandbox.steps as Record<number, string>;

  const isCompleted = info.group === 'completed';
  const isFailed = info.group === 'failed';
  const currentStep = isCompleted
    ? DEFAULT_TOTAL_STEPS
    : isFailed
      ? Math.max(1, Math.min(DEFAULT_TOTAL_STEPS, info.failedStep ?? 1))
      : Math.max(0, Math.min(DEFAULT_TOTAL_STEPS, info.step));

  const usePercentMode = typeof percent === 'number';
  const fillPct = usePercentMode
    ? Math.max(0, Math.min(100, percent))
    : (currentStep / DEFAULT_TOTAL_STEPS) * 100;

  const stepLabel =
    currentStep >= 1
      ? stepShortTitles[currentStep] || stepNames[currentStep] || ''
      : stepNames[0] || '';
  const trackTitle =
    customTitle ??
    (stepLabel
      ? `${currentStep}/${DEFAULT_TOTAL_STEPS} · ${stepLabel}`
      : `${currentStep}/${DEFAULT_TOTAL_STEPS}`);

  return (
    <div
      className={`cf-step-track${isFailed ? ' is-failed' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={usePercentMode ? 100 : DEFAULT_TOTAL_STEPS}
      aria-valuenow={usePercentMode ? Math.round(fillPct) : currentStep}
      title={trackTitle}
    >
      {fillPct > 0 && (
        <span
          className="cf-step-fill"
          style={{ width: `${fillPct}%` }}
        />
      )}
    </div>
  );
}
