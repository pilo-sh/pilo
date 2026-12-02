import { Badge } from '@shadcnstack/react/components/badge';
import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { useI18n } from '@/i18n/i18n';
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from './identity.constants';
import type { OAuthProvider, OAuthProviderType } from './identity.types';

// The first step of adding a provider: the service. A built-in one the instance already has is
// edited from the list; OIDC can be chosen again, each provider under its own id.
export function ProviderPicker({
  providers,
  value,
  onChange,
}: {
  providers: readonly OAuthProvider[];
  value: OAuthProviderType | undefined;
  onChange: (type: OAuthProviderType) => void;
}) {
  const { t } = useI18n();
  const choices = [
    ...BUILT_IN_PROVIDERS.map((type) => ({
      type: type as OAuthProviderType,
      name: PROVIDER_NAMES[type],
      lead: type as string,
      added: providers.some((one) => one.provider === type),
    })),
    {
      type: 'oidc' as const,
      name: t('identity.picker.oidc'),
      lead: t('identity.picker.oidcLead'),
      added: false,
    },
  ];
  return (
    <div className="flex flex-col gap-3">
      <ChoiceboxGroup
        label={t('identity.picker.title')}
        value={value ?? null}
        onValueChange={(next) => onChange(next as OAuthProviderType)}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {choices.map((choice) => (
          <Choicebox
            key={choice.type}
            value={choice.type}
            disabled={choice.added}
            description={choice.added ? t('identity.picker.addedLead') : choice.lead}
            badge={
              choice.added && (
                <Badge variant="muted" size="sm">
                  {t('identity.picker.added')}
                </Badge>
              )
            }
          >
            {choice.name}
          </Choicebox>
        ))}
      </ChoiceboxGroup>
      <p className="text-xs text-foreground-secondary">{t('identity.picker.note')}</p>
    </div>
  );
}
