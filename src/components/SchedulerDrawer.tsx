import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAppData } from '../context/AppDataContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import type { SchedulerItem } from '../types';
import { isValidGithubInput } from '../utils/format';
import { CloseIcon } from './Icons';
import { WheelPicker } from './WheelPicker';

const MODAL_FADE_MS = 250;

interface SchedulerDrawerProps {
  open: boolean;
  editingItem: SchedulerItem | null;
  onClose: () => void;
}

export function SchedulerDrawer({ open, editingItem, onClose }: SchedulerDrawerProps) {
  const { saveScheduler } = useAppData();
  const { showToast } = useToast();
  const { t } = useI18n();

  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState(9);
  const [saving, setSaving] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setGithubUrl(editingItem?.github_url || '');
      setDay(editingItem ? Number(editingItem.scheduler_day ?? 0) : 0);
      setTime(editingItem ? Number(editingItem.scheduler_time ?? 1) : 9);
      setResetSignal((n) => n + 1);
      setMounted(true);
      return;
    }

    setVisible(false);
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, MODAL_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [open, editingItem]);

  useEffect(() => {
    if (!mounted || !open) return;
    const backdrop = backdropRef.current;
    if (backdrop) void backdrop.getBoundingClientRect();
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setVisible(true);
        if (!editingItem) inputRef.current?.focus();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [mounted, open, editingItem]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const rawUrl = githubUrl.trim();
    if (!isValidGithubInput(rawUrl)) {
      showToast(t('home.invalidGithubUrl'));
      inputRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const ok = await saveScheduler({
        editingUuid: editingItem?.scheduler_uuid ?? null,
        githubUrl: rawUrl,
        schedulerDay: day,
        schedulerTime: time,
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      ref={backdropRef}
      className={`cf-modal-backdrop${visible ? ' is-open' : ''}`}
      id="schedulerModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cf-modal-card" role="dialog" aria-modal="true" aria-labelledby="schedulerModalTitle">
        <form id="schedulerForm" className="cf-modal-form" noValidate onSubmit={handleSubmit}>
          <div className="cf-modal-header">
            <h3 className="cf-modal-title" id="schedulerModalTitle">
              {editingItem ? t('scheduler.editTitle') : t('scheduler.add')}
            </h3>
            <button
              type="button"
              className="cf-modal-close"
              id="closeSchedulerModalBtn"
              aria-label={t('common.close')}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>

          <div className="cf-modal-body">
            <div className="cf-form-field">
              <label className="cf-form-label" htmlFor="schedGithubInput">
                {t('scheduler.githubRepo')}
              </label>
              <input
                ref={inputRef}
                type="text"
                id="schedGithubInput"
                className="cf-kumo-input"
                placeholder={t('scheduler.githubPlaceholder')}
                autoComplete="off"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
              />
            </div>

            <div className="cf-form-field">
              <span className="cf-form-label">{t('scheduler.dayAndTime')}</span>
              <WheelPicker
                day={day}
                time={time}
                resetSignal={resetSignal}
                onDayChange={setDay}
                onTimeChange={setTime}
              />
            </div>
          </div>

          <div className="cf-modal-footer">
            <button
              type="button"
              className="cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-soft"
              id="cancelSchedulerBtn"
              onClick={onClose}
            >
              <span>{t('common.cancel')}</span>
            </button>
            <button
              type="submit"
              className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-primary-ghost cf-modal-footer-btn cf-modal-save-btn${
                saving ? ' is-loading' : ''
              }`}
              id="saveSchedulerBtn"
              disabled={saving}
              aria-busy={saving || undefined}
            >
              <span>{t('common.save')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
