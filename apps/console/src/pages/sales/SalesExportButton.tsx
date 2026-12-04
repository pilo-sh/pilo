import { Button } from '@shadcnstack/react/components/button';
import { Download } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';

// In a sales list's header: the list as a CSV, with its current filters. The page says why an
// export was refused (too many rows) under its toolbar.
export function SalesExportButton({
  pending,
  onExport,
}: {
  pending: boolean;
  onExport: () => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      variant="outline"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={onExport}
    >
      <Download aria-hidden="true" />
      {t('sales.export.label')}
    </Button>
  );
}
