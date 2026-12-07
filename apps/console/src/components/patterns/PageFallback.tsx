import { Spinner } from '@shadcnstack/react/components/spinner';
import { useI18n } from '@/i18n/i18n';

// What a page shows while its code loads, on the first visit only: later navigations keep the
// previous page on screen until the next one is ready.
export function PageFallback() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-64 flex-1 items-center justify-center">
      <Spinner label={t('patterns.loading')} />
    </div>
  );
}
