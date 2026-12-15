import { useEffect, useState } from 'react';

interface CountBadgeProps {
  id?: string;
  value: string | number;
  ready: boolean;
  delayMs?: number;
}

export function CountBadge({ id, value, ready, delayMs = 0 }: CountBadgeProps) {
  const [revealed, setRevealed] = useState(ready);
  const [applyDelay, setApplyDelay] = useState(false);

  useEffect(() => {
    if (!ready) {
      setRevealed(false);
      setApplyDelay(false);
      return;
    }
    if (revealed) return;

    if (delayMs > 0) setApplyDelay(true);
    let clearTimer: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      setRevealed(true);
      if (delayMs > 0) {
        clearTimer = window.setTimeout(() => {
          setApplyDelay(false);
        }, delayMs + 420);
      }
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [ready, revealed, delayMs]);

  const isVisible = ready && revealed;

  return (
    <span
      id={id}
      className={`cf-badge-dashed${!isVisible ? ' is-count-pending' : ''}`}
      style={applyDelay && delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {ready ? value : ''}
    </span>
  );
}
