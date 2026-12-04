import { useI18n } from '@/i18n/i18n';
import { SegmentedChoice } from '../CatalogParts';
import { PRODUCT_VISIBILITIES } from '../catalog.constants';
import type { ProductVisibility } from '../catalog.types';

// Public or private: a private product stays out of the app's catalog and sells only through a
// checkout link.
export function VisibilityField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: ProductVisibility;
  onChange: (value: ProductVisibility) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className="text-sm font-medium">
        {t('productNew.visibility')}
      </p>
      <SegmentedChoice
        labelledby={id}
        value={value}
        onChange={onChange}
        options={PRODUCT_VISIBILITIES.map((one) => ({
          value: one,
          label: t(`products.visibilities.${one}`),
        }))}
        className="w-full"
      />
      <p className="text-xs text-foreground-secondary">
        {t(value === 'PRIVATE' ? 'productNew.privateHint' : 'productNew.publicHint')}
      </p>
    </div>
  );
}
