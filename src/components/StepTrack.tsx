import { useEffect, useRef, useState } from 'react';
import { STEP_LIGHT_MS } from '../constants/api';
import { useAppData } from '../context/AppDataContext';
import { useI18n } from '../context/I18nContext';
import type { StatusInfo } from '../types';
import { getLitCount } from '../utils/format';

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

interface StepTrackProps {
  uuid: string;
  info: StatusInfo;
}

export function StepTrack({ uuid, info }: StepTrackProps) {
  const { litTrackerRef } = useAppData();
  const { messages } = useI18n();
  const stepShortTitles = messages.sandbox.stepShortTitles as Record<number, string>;
  const stepNames = messages.sandbox.steps as Record<number, string>;
  const now = Date.now();
  const litCount = getLitCount(info);
  const tracker = litTrackerRef.current;

  const prev = tracker.prevLit[uuid];
  if (prev !== undefined && litCount > prev) {
    for (let s = prev + 1; s <= litCount; s += 1) {
      tracker.litAt[`${uuid}:${s}`] = now;
    }
  }
  tracker.prevLit[uuid] = litCount;

  const steps = [1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="cf-step-track">
      {steps.map((s) => {
        let cls = 'cf-step-bar';
        if (info.group === 'completed') cls += ' all-done';
        else if (info.group === 'running') {
          if (s < info.step) cls += ' done';
          else if (s === info.step) cls += ' current';
        } else if (info.group === 'failed') {
          if (info.failedStep !== null && s < info.failedStep) cls += ' failed-done';
          else if (s === info.failedStep) cls += ' failed';
        }

        let delayStyle: { animationDelay: string } | undefined;
        const litAt = tracker.litAt[`${uuid}:${s}`];
        if (litAt) {
          const elapsed = now - litAt;
          if (elapsed < STEP_LIGHT_MS) {
            cls += ' lighting';
            delayStyle = { animationDelay: `-${elapsed}ms` };
          } else {
            delete tracker.litAt[`${uuid}:${s}`];
          }
        }

        const stepTitle = `${s}/7 · ${stepShortTitles[s] || stepNames[s] || ''}`;
        return <span key={s} className={cls} style={delayStyle} title={stepTitle} />;
      })}
    </div>
  );
}
