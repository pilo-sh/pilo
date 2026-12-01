import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { Input } from '@shadcnstack/react/components/input';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import {
  FIRST_VISITS,
  ORGANIZATION_NAME_MAX_LENGTH,
  PLACEHOLDERS,
} from './organizations.constants';
import { firstVisitAllowed } from './organizations.rules';
import type { FirstVisit, OrganizationForm } from './organizations.types';

// What happens at a person's first visit. Creating a team organization names it inside its own
// choice; a choice whose kind of organization is off cannot be picked.
export function FirstVisitCard({
  form,
  onChange,
  nameRefused,
  editable,
}: {
  form: OrganizationForm;
  onChange: (next: Partial<OrganizationForm>) => void;
  nameRefused: boolean;
  editable: boolean;
}) {
  const { t } = useI18n();
  const nameField = (
    <span className="mt-2 flex flex-col gap-1.5">
      <span className="flex items-center gap-3">
        <span aria-hidden="true">{t('organizations.firstVisit.named')}</span>
        <Input
          className="min-w-0 flex-1 font-mono text-foreground"
          value={form.name}
          maxLength={ORGANIZATION_NAME_MAX_LENGTH}
          onChange={(event) => onChange({ name: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          readOnly={!editable}
          aria-label={t('organizations.firstVisit.nameLabel')}
          aria-describedby="organization-name-hint"
          aria-invalid={nameRefused || undefined}
        />
      </span>
      <span id="organization-name-hint" className={nameRefused ? 'text-destructive' : undefined}>
        {t('organizations.firstVisit.nameHint', PLACEHOLDERS)}
      </span>
    </span>
  );

  return (
    <SettingsCard
      title={t('organizations.firstVisit.title')}
      description={t('organizations.firstVisit.lead')}
    >
      <ChoiceboxGroup
        label={t('organizations.firstVisit.title')}
        value={form.visit}
        onValueChange={(next) => onChange({ visit: next as FirstVisit })}
        disabled={!editable}
        className="flex-col"
      >
        {FIRST_VISITS.map((visit) => {
          const allowed = firstVisitAllowed(visit, form);
          const chosen = visit === form.visit;
          return (
            <Choicebox
              key={visit}
              value={visit}
              indicator
              disabled={!allowed}
              description={
                !allowed
                  ? t(`organizations.firstVisit.options.${visit}.needs`)
                  : visit === 'team'
                    ? chosen
                      ? nameField
                      : undefined
                    : t(`organizations.firstVisit.options.${visit}.lead`)
              }
            >
              {t(`organizations.firstVisit.options.${visit}.label`)}
            </Choicebox>
          );
        })}
      </ChoiceboxGroup>
    </SettingsCard>
  );
}
