import { Button } from '@shadcnstack/react/components/button';
import { Card, CardContent, CardFooter } from '@shadcnstack/react/components/card';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { Info } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { Navigate } from 'react-router';
import { settingsHome } from '@/app/nav';
import { routePath } from '@/app/routes';
import { useChangePassword, usePasswordSignIn } from '@/session/session';
import { PASSWORD_MIN_LENGTH } from './account.constants';

// The signed-in admin changes their own password, with the current one. The API ends their other
// sessions; this one stays open.
export function PasswordPage() {
  const { t } = useI18n();
  const change = useChangePassword();
  const password = usePasswordSignIn();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);

  const refused = new Set(
    change.error instanceof ApiError && change.error.code === 'ADMIN_PASSWORD_INVALID'
      ? ['currentPassword']
      : invalidFields(change.error),
  );
  const shortNext = tried && next.length < PASSWORD_MIN_LENGTH;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (change.isPending) return;
    setTried(true);
    setSaved(false);
    if (!current || next.length < PASSWORD_MIN_LENGTH) return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setTried(false);
          setSaved(true);
        },
      },
    );
  };

  // A developer the platform signs in has no password here.
  if (!password) return <Navigate to={routePath(settingsHome())} replace />;

  return (
    <Page width="narrow" title={t('password.title')} description={t('password.lead')}>
      <form onSubmit={submit} noValidate>
        <Card>
          <CardContent className="flex flex-col gap-5">
            {change.isError && <ErrorAlert error={change.error} />}
            <FormRow id="password-current" label={t('password.current')}>
              <PasswordInput
                id="password-current"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
                autoComplete="current-password"
                required
                invalid={refused.has('currentPassword') || (tried && !current)}
                showLabel={t('form.show')}
                hideLabel={t('form.hide')}
              />
            </FormRow>
            <FormRow
              id="password-new"
              label={t('password.new')}
              description={t('auth.rule')}
              error={shortNext ? t('auth.rule') : undefined}
            >
              <PasswordInput
                id="password-new"
                value={next}
                onChange={(event) => {
                  setNext(event.target.value);
                  setSaved(false);
                }}
                autoComplete="new-password"
                required
                invalid={refused.has('newPassword') || shortNext}
                showLabel={t('form.show')}
                hideLabel={t('form.hide')}
              />
            </FormRow>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-3 border-t border-border sm:flex-row sm:items-center sm:justify-between">
            {saved ? (
              <span role="status" className="text-sm text-foreground-secondary">
                {t('password.done')}
              </span>
            ) : (
              <span className="flex items-start gap-2 text-sm text-foreground-secondary">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-medium text-foreground">{t('password.noteTitle')}.</span>{' '}
                  {t('password.note')}
                </span>
              </span>
            )}
            <Button
              type="submit"
              size="sm"
              className="shrink-0 self-end sm:self-auto"
              disabled={change.isPending || !(current || next)}
            >
              {change.isPending ? t('patterns.saving') : t('password.submit')}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </Page>
  );
}
