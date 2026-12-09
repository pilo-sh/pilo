import { BrandMark } from '@/components/patterns/BrandMark';
import { Button } from '@shadcnstack/react/components/button';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields, refusedDestinations } from '@/lib/errors';
import { PROVIDER_NAMES } from './identity.constants';
import {
  providerAvailable,
  providerForm,
  providerId,
  providerInput,
  providerProblems,
} from './identity.providers';
import { useConfigureProvider, useRemoveProvider } from './identity.queries';
import { ProviderFields } from './ProviderFields';
import { ProviderPicker } from './ProviderPicker';
import type { OAuthProvider, OAuthProviderForm, OAuthProviderType } from './identity.types';

// The sheet of a sign-in provider, over the sign-in settings. Adding one starts by choosing its
// service (unless the address names it), then fills its fields; a stored one opens on its fields,
// with Remove. Closing it goes back to the settings.
export function ProviderSheet({
  providers,
  stored,
  initialType,
  onClose,
}: {
  providers: readonly OAuthProvider[];
  stored?: OAuthProvider;
  initialType?: string | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const configure = useConfigureProvider();
  const remove = useRemoveProvider();
  const [type, setType] = useState<OAuthProviderType | undefined>(
    stored?.type ??
      (initialType && providerAvailable(initialType, providers) ? initialType : undefined),
  );
  const [fromPicker] = useState(!type);
  const [picked, setPicked] = useState<OAuthProviderType>();
  const [form, setForm] = useState<OAuthProviderForm>(() => providerForm(type ?? 'oidc', stored));
  const [problems, setProblems] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);

  const title = !type
    ? t('identity.picker.title')
    : type !== 'oidc'
      ? PROVIDER_NAMES[type]
      : (stored?.displayName ?? t('identity.picker.oidcTitle'));
  const refused = [...problems, ...invalidFields(configure.error)];
  // A refusal found before sending reads as the API's own.
  const error = problems.length
    ? new ApiError({ status: 400, code: 'INVALID_REQUEST', fields: problems })
    : configure.error;

  const submit = () => {
    if (!type) {
      if (picked) {
        setType(picked);
        setForm(providerForm(picked));
      }
      return;
    }
    const found = providerProblems(type, form, stored);
    setProblems(found);
    if (found.length) return;
    configure.mutate(
      { id: providerId(type, form), input: providerInput(type, form) },
      { onSuccess: onClose },
    );
  };

  const back = () => {
    setType(undefined);
    setProblems([]);
    configure.reset();
  };

  return (
    <>
      <FormSheet
        open
        onOpenChange={(open) => !open && onClose()}
        title={title}
        icon={type ? <BrandMark id={type} name={title} size="md" /> : undefined}
        description={type ? t(`identity.provider.leads.${type}`) : t('identity.picker.lead')}
        submitLabel={t(
          !type
            ? 'identity.picker.continue'
            : stored
              ? 'identity.provider.save'
              : 'identity.provider.add',
        )}
        pending={configure.isPending}
        error={error}
        onSubmit={submit}
        secondaryActions={
          stored && (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              onClick={() => setRemoving(true)}
            >
              {t('identity.provider.remove')}
            </Button>
          )
        }
      >
        {type ? (
          <>
            {fromPicker && (
              <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={back}>
                <ArrowLeft aria-hidden="true" />
                {t('identity.provider.back')}
              </Button>
            )}
            <ProviderFields
              type={type}
              stored={stored}
              form={form}
              onChange={setForm}
              refused={refused}
              unreachable={problems.length ? [] : refusedDestinations(configure.error)}
            />
          </>
        ) : (
          <ProviderPicker providers={providers} value={picked} onChange={setPicked} />
        )}
      </FormSheet>
      {stored && (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t('identity.provider.removeTitle', { name: title })}
          description={t('identity.provider.removeConfirm', { name: title })}
          confirmLabel={t('identity.provider.remove')}
          destructive
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(stored.provider, {
              onSuccess: onClose,
              onError: (failure) => {
                if (failure instanceof ApiError && failure.code === 'OAUTH_PROVIDER_NOT_CONFIGURED')
                  onClose();
              },
            })
          }
        />
      )}
    </>
  );
}
