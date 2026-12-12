import { useI18n } from '../context/I18nContext';
import type { PaginationMeta } from '../types';
import { CaretRightIcon } from './Icons';

interface PaginationBarProps {
  pagination: PaginationMeta;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}

function buildPageRange(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function PaginationBar({ pagination, disabled = false, onPageChange }: PaginationBarProps) {
  const { t } = useI18n();
  const { page, total_pages: totalPages, has_prev: hasPrev, has_next: hasNext } = pagination;

  if (totalPages <= 1) return null;

  const range = buildPageRange(page, totalPages);

  return (
    <nav className="cf-pagination-bar" aria-label="Pagination">
      <button
        type="button"
        className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-page-btn cf-page-btn--nav"
        disabled={disabled || !hasPrev}
        title={t('common.prevPage')}
        aria-label={t('common.prevPage')}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        <span className="cf-page-icon-prev" aria-hidden="true">
          <CaretRightIcon />
        </span>
      </button>

      <div className="cf-pagination-pages">
        {range.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span key={`e-${idx}`} className="cf-page-ellipsis" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`cf-kumo-btn cf-kumo-btn-sm cf-page-btn${entry === page ? ' is-active' : ''}`}
              disabled={disabled || entry === page}
              aria-current={entry === page ? 'page' : undefined}
              onClick={() => onPageChange(entry)}
            >
              {entry}
            </button>
          )
        )}
      </div>

      <button
        type="button"
        className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-page-btn cf-page-btn--nav"
        disabled={disabled || !hasNext}
        title={t('common.nextPage')}
        aria-label={t('common.nextPage')}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        <CaretRightIcon />
      </button>
    </nav>
  );
}
