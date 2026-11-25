import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const DIALOG_FADE_MS = 220;

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }

    setVisible(false);
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, DIALOG_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!mounted || !open) return;
    const backdrop = backdropRef.current;
    if (backdrop) void backdrop.getBoundingClientRect();
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setVisible(true);
        cancelBtnRef.current?.focus({ preventScroll: true });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [mounted, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={backdropRef}
      className={`cf-confirm-backdrop${visible ? ' is-open' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="cf-confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmDialogTitle"
        aria-describedby="confirmDialogDesc"
      >
        <div className="cf-confirm-header">
          <h3 className="cf-confirm-title" id="confirmDialogTitle">
            {title}
          </h3>
        </div>

        <div className="cf-confirm-body">
          <p className="cf-confirm-desc" id="confirmDialogDesc">
            {description}
          </p>
        </div>

        <div className="cf-confirm-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-soft"
            disabled={busy}
            onClick={onCancel}
          >
            <span>{cancelLabel}</span>
          </button>
          <button
            type="button"
            className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn${
              destructive ? ' cf-kumo-btn-danger-ghost' : ' cf-kumo-btn-primary'
            }${busy ? ' is-loading' : ''}`}
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={onConfirm}
          >
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
