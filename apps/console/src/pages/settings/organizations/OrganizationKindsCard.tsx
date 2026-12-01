import { Switch } from '@shadcnstack/react/components/switch';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { ORGANIZATION_KINDS } from './organizations.constants';
import type { OrganizationForm, OrganizationKind } from './organizations.types';

// The kinds of organization the product offers: at least one stays on.
export function OrganizationKindsCard({
  form,
  onToggle,
  refused,
  editable,
}: {
  form: OrganizationForm;
  onToggle: (kind: OrganizationKind, on: boolean) => void;
  refused: boolean;
  editable: boolean;
}) {
  const { t } = useI18n();
  return (
    <SettingsCard
      title={t('organizations.kinds.title')}
      description={t('organizations.kinds.lead')}
    >
      <div className="flex flex-col divide-y divide-border">
        {ORGANIZATION_KINDS.map((kind) => (
          <div
            key={kind}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span id={`organization-kind-${kind}`} className="text-sm font-medium">
                {t(`organizations.kinds.${kind}.label`)}
              </span>
              <span
                id={`organization-kind-${kind}-hint`}
                className="text-[13px] text-foreground-secondary"
              >
                {t(`organizations.kinds.${kind}.lead`)}
              </span>
            </div>
            <Switch
              checked={form[kind]}
              onCheckedChange={(on) => onToggle(kind, on)}
              disabled={!editable}
              aria-labelledby={`organization-kind-${kind}`}
              aria-describedby={`organization-kind-${kind}-hint`}
              aria-invalid={refused || undefined}
            />
          </div>
        ))}
      </div>
      {refused && (
        <p role="alert" className="text-sm text-destructive">
          {t('organizations.kinds.required')}
        </p>
      )}
    </SettingsCard>
  );
}
