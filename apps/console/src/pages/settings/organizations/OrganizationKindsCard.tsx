import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import {
  FIRST_VISITS,
  ORGANIZATION_KINDS,
  ORGANIZATION_NAME_MAX_LENGTH,
  PLACEHOLDERS,
} from './organizations.constants';
import { useSaveOrganizationSettings } from './organizations.queries';
import { firstVisitAllowed, firstVisitOf } from './organizations.rules';
import type { FirstVisit, OrganizationKind, OrganizationSettings } from './organizations.types';

// The kinds of organization (at least one), then what happens at a person's first visit: a kind
// turned off closes the choice that needs it.
export function OrganizationKindsCard({
  settings,
  editable,
}: {
  settings: OrganizationSettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const save = useSaveOrganizationSettings();
  const [kinds, setKinds] = useState({
    team: settings.teamOrganizationsEnabled,
    personal: settings.personalOrganizationEnabled,
  });
  const [visit, setVisit] = useState<FirstVisit>(firstVisitOf(settings));
  const [name, setName] = useState(settings.defaultOrganizationName);
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);

  const noKind = !kinds.team && !kinds.personal;
  const nameRefused = !name.trim() || name.trim().length > ORGANIZATION_NAME_MAX_LENGTH;
  const dirty =
    kinds.team !== settings.teamOrganizationsEnabled ||
    kinds.personal !== settings.personalOrganizationEnabled ||
    visit !== firstVisitOf(settings) ||
    name.trim() !== settings.defaultOrganizationName;

  const toggleKind = (kind: OrganizationKind, on: boolean) => {
    const next = { ...kinds, [kind]: on };
    setKinds(next);
    if (!firstVisitAllowed(visit, next)) setVisit('nothing');
    setSaved(false);
  };

  const submit = () => {
    setTried(true);
    if (noKind || nameRefused) return;
    save.mutate(
      {
        teamOrganizationsEnabled: kinds.team,
        personalOrganizationEnabled: kinds.personal,
        autoCreateOrganization: visit === 'team',
        ensurePersonalOrganization: visit === 'personal',
        defaultOrganizationName: name.trim(),
      },
      { onSuccess: () => setSaved(true) },
    );
  };

  return (
    <SettingsCard
      title={t('organizations.kinds.title')}
      description={t('organizations.kinds.lead')}
      {...(editable
        ? { onSubmit: submit, dirty, pending: save.isPending, error: save.error, saved }
        : {})}
    >
      <div className="flex flex-col divide-y divide-border">
        {ORGANIZATION_KINDS.map((kind) => (
          <div key={kind} className="flex items-center justify-between gap-4 py-3 first:pt-0">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span id={`organization-kind-${kind}`} className="text-sm font-medium">
                {t(`organizations.kinds.${kind}.label`)}
              </span>
              <span id={`organization-kind-${kind}-hint`} className="text-xs text-muted-foreground">
                {t(`organizations.kinds.${kind}.lead`)}
              </span>
            </div>
            <Switch
              checked={kinds[kind]}
              onCheckedChange={(on) => toggleKind(kind, on)}
              disabled={!editable}
              aria-labelledby={`organization-kind-${kind}`}
              aria-describedby={`organization-kind-${kind}-hint`}
              aria-invalid={(tried && noKind) || undefined}
            />
          </div>
        ))}
      </div>
      {tried && noKind && (
        <p role="alert" className="text-sm text-destructive">
          {t('organizations.kinds.required')}
        </p>
      )}
      <div className="flex flex-col gap-2 border-t border-border pt-5">
        <div className="flex flex-col gap-0.5">
          <span id="first-visit-title" className="text-sm font-medium">
            {t('organizations.firstVisit.title')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('organizations.firstVisit.lead')}
          </span>
        </div>
        <ChoiceboxGroup
          labelledby="first-visit-title"
          value={visit}
          onValueChange={(next) => {
            setVisit(next as FirstVisit);
            setSaved(false);
          }}
          disabled={!editable}
          className="flex-col"
        >
          {FIRST_VISITS.map((one) => {
            const allowed = firstVisitAllowed(one, kinds);
            return (
              <Choicebox
                key={one}
                value={one}
                indicator
                disabled={!allowed}
                description={t(
                  `organizations.firstVisit.options.${one}.${allowed ? 'lead' : 'needs'}`,
                )}
              >
                {t(`organizations.firstVisit.options.${one}.label`)}
              </Choicebox>
            );
          })}
        </ChoiceboxGroup>
        {visit === 'team' && (
          <FormRow
            id="organization-name"
            label={t('organizations.firstVisit.named')}
            description={t('organizations.firstVisit.nameHint', PLACEHOLDERS)}
          >
            <Input
              id="organization-name"
              className="font-mono"
              value={name}
              maxLength={ORGANIZATION_NAME_MAX_LENGTH}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
              autoComplete="off"
              readOnly={!editable}
              aria-invalid={(tried && nameRefused) || undefined}
            />
          </FormRow>
        )}
      </div>
    </SettingsCard>
  );
}
