import { KeyRound } from 'lucide-react';
import { Badge } from '@shadcnstack/react/components/badge';
import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { BrandMark } from '@/components/patterns/BrandMark';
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
      lead: undefined as string | undefined,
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
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {choices.map((choice) => (
          <Choicebox
            key={choice.type}
            value={choice.type}
            disabled={choice.added}
            className={choice.type === 'oidc' ? 'items-center sm:col-span-2' : 'items-center'}
            icon={
              choice.type === 'oidc' ? (
                <span
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card"
                  aria-hidden="true"
                >
                  <KeyRound className="size-4 text-foreground-secondary" />
                </span>
              ) : (
                <BrandMark id={choice.type} name={choice.name} size="md" />
              )
            }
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
