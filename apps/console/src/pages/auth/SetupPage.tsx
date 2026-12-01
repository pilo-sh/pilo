import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { Info } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { useCompleteSetup } from '@/session/session';
import { AuthLayout } from './AuthLayout';

// The setup token, read once from the address's fragment (a fragment never reaches a server),
// then taken out of the address bar and kept in memory only.
function takeToken(): string {
  const token = decodeURIComponent(window.location.hash.slice(1));
  if (token) {
    history.replaceState(history.state, '', window.location.pathname + window.location.search);
  }
  return token;
}

// First run (ADR-015 § 4): the API writes a link to this page at start, the setup token after its
// `#`. Without it, the page says to open that link.
export function SetupPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const setup = useCompleteSetup();
  const [token] = useState(takeToken);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const invalid = (field: string) => invalidFields(setup.error).includes(field);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (setup.isPending) return;
    setup.mutate(
      { token, ...form },
      { onSuccess: () => void navigate(routePath('overview'), { replace: true }) },
    );
  };

  return (
    <AuthLayout title={t('setup.title')} lead={t('setup.lead')}>
      {token ? (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {setup.error ? <ErrorAlert error={setup.error} /> : null}
          <FormRow id="setup-name" label={t('form.name')}>
            <Input
              id="setup-name"
              autoComplete="name"
              required
              aria-invalid={invalid('name') || undefined}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </FormRow>
          <FormRow id="setup-email" label={t('form.email')}>
            <Input
              id="setup-email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={invalid('email') || undefined}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </FormRow>
          <FormRow id="setup-password" label={t('form.password')} description={t('auth.rule')}>
            <PasswordInput
              id="setup-password"
              autoComplete="new-password"
              required
              invalid={invalid('password')}
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
          </FormRow>
          <Button type="submit" className="mt-1 w-full" disabled={setup.isPending}>
            {t('setup.submit')}
          </Button>
        </form>
      ) : (
        <Alert variant="info">
          <Info aria-hidden="true" />
          <AlertTitle>{t('setup.noTokenTitle')}</AlertTitle>
          <AlertDescription>{t('setup.noToken')}</AlertDescription>
        </Alert>
      )}
    </AuthLayout>
  );
}
