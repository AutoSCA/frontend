import { useI18n } from '../../context/I18nContext';
import { ArrowRight11Icon } from '../Icons';

interface VersionInlineProps {
  currentVer: string;
  fixText: string;
}

export function VersionInline({ currentVer, fixText }: VersionInlineProps) {
  const { t } = useI18n();

  if (!fixText) {
    return (
      <>
        <span className="cf-vt-ver-cur">{currentVer}</span>
        <span className="cf-vt-ver-arrow" aria-hidden="true">
          ·
        </span>
        <span className="cf-vt-ver-none">{t('report.version.unpatched')}</span>
      </>
    );
  }

  const suffix = t('report.version.aboveSuffix');
  const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const suffixRe = new RegExp(`\\s+${escapedSuffix}$`);
  const hasSuffix = Boolean(suffix) && suffixRe.test(fixText);
  const targetNum = hasSuffix ? fixText.replace(suffixRe, '').trim() : fixText;

  return (
    <>
      <span className="cf-vt-ver-cur">{currentVer}</span>
      <span className="cf-vt-ver-arrow" aria-hidden="true">
        <ArrowRight11Icon />
      </span>
      <span className="cf-vt-ver-fix">
        <span className="cf-vt-ver-target">{targetNum}</span>
        {hasSuffix && <span className="cf-vt-ver-suffix">{suffix}</span>}
      </span>
    </>
  );
}
