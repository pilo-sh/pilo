import { Button } from '@pilo/ui/components/button';
import { Input } from '@pilo/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@pilo/ui/components/native-select';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate } from 'react-router';
import { loadConsole, routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { FormRow } from '@/components/patterns/FormRow';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { failureReason } from '@/platform/platform';
import type { PlatformCreatedApplication } from '@/platform/platform.types';
import { signOut, usePlatformAccount, useSession } from '@/session/session';
import { SLUG_MAX_LENGTH } from './cloud.constants';
import { useCreateApplication, useOpenCreatedApplication } from './cloud.queries';
import { isSlug, slugFrom } from './cloud.rules';
import { PlatformFailureAlert } from './PlatformFailureAlert';
import { useWorkspaces } from './workspace/workspace.queries';

// Cloud mode's "new application": a name, and the slug its address carries, suggested from the
// name until the developer writes their own. The platform creates it on the instance, where the
// developer owns it; the console then signs them in to the instance and opens it. This is also
// where a developer without any application lands: signed in to the platform only, so the page
// names them and lets them sign out.
export function NewApplicationPage() {
  const { t } = useI18n();
  const session = useSession();
  const platform = usePlatformAccount();
  const create = useCreateApplication();
  const open = useOpenCreatedApplication();
  const [name, setName] = useState('');
  const [ownSlug, setOwnSlug] = useState<string>();
  const [tried, setTried] = useState(false);
  // Created but not opened yet (the second step failed): trying again only opens it.
  const [created, setCreated] = useState<PlatformCreatedApplication>();
  const [leaving, setLeaving] = useState(false);
  const [chosenWorkspace, setChosenWorkspace] = useState<string>();
  const workspaces = useWorkspaces(Boolean(platform.data));

  const signedIn = Boolean(session.data);
  // Signed in to the instance, the platform is asked who this is: wait for its answer.
  if (signedIn && platform.isPending) return <PageFallback />;
  if (signedIn && platform.isError) {
    return (
      <AuthLayout title={t('cloud.new.title')} lead={t('cloud.new.lead')}>
        <PlatformFailureAlert error={platform.error} />
        <Button variant="outline" className="w-full" onClick={() => void platform.refetch()}>
          {t('patterns.retry')}
        </Button>
        <BackToConsole />
      </AuthLayout>
    );
  }
  const account = platform.data;
  // No session on the platform: sign in first. With the instance's session alone (the platform's
  // has ended), that address leaves for the console.
  if (!account) return <Navigate to={routePath('signIn')} replace />;
  if (workspaces.isPending) return <PageFallback />;

  // The workspaces where the developer may create an application: an owner's or an admin's.
  const choices = (workspaces.data ?? []).filter((one) => one.role !== 'developer');
  const workspaceId = chosenWorkspace ?? choices[0]?.id;

  const slug = ownSlug ?? slugFrom(name);
  const failure = open.error ?? create.error ?? workspaces.error;
  const reason = failure ? failureReason(failure) : undefined;
  const nameError = tried && name.trim() === '' ? t('cloud.new.nameRequired') : undefined;
  const slugError =
    tried && !isSlug(slug)
      ? t('cloud.new.slugRule')
      : create.error && reason === 'slug_taken'
        ? t('cloud.errors.slug_taken.title')
        : undefined;
  const busy = create.isPending || open.isPending || open.isSuccess;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (created) {
      open.mutate(created);
      return;
    }
    setTried(true);
    if (name.trim() === '' || !isSlug(slug) || !workspaceId) return;
    create.mutate(
      { name: name.trim(), slug, workspaceId },
      {
        onSuccess: (application) => {
          setCreated(application);
          open.mutate(application);
        },
      },
    );
  };

  const leave = () => {
    setLeaving(true);
    void signOut().finally(() => setLeaving(false));
  };

  return (
    <AuthLayout
      title={t('cloud.new.title')}
      lead={t('cloud.new.lead')}
      footer={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{t('cloud.new.signedInAs', { email: account.email })}</span>
          <Button variant="link" className="h-auto p-0" disabled={leaving} onClick={leave}>
            {t('shell.signOut')}
          </Button>
        </span>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {created && open.error ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t('cloud.new.createdNotOpened', { name: created.name })}
          </p>
        ) : null}
        <PlatformFailureAlert error={failure} onField={open.error ? [] : ['slug_taken']} />
        {choices.length > 1 && (
          <FormRow id="application-workspace" label={t('cloud.new.workspace')}>
            <NativeSelect
              id="application-workspace"
              className="w-full"
              disabled={Boolean(created)}
              value={workspaceId}
              onChange={(event) => setChosenWorkspace(event.target.value)}
            >
              {choices.map((one) => (
                <NativeSelectOption key={one.id} value={one.id}>
                  {one.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
        )}
        <FormRow
          id="application-name"
          label={t('cloud.new.name')}
          {...(nameError ? { error: nameError } : {})}
        >
          <Input
            id="application-name"
            autoComplete="off"
            required
            disabled={Boolean(created)}
            aria-invalid={nameError ? true : undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormRow>
        <FormRow
          id="application-slug"
          label={t('cloud.new.slug')}
          description={t('cloud.new.slugHint', { slug: slug || t('cloud.new.slugExample') })}
          {...(slugError ? { error: slugError } : {})}
        >
          <Input
            id="application-slug"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={SLUG_MAX_LENGTH}
            disabled={Boolean(created)}
            aria-invalid={slugError ? true : undefined}
            className="font-mono"
            value={slug}
            onChange={(event) => setOwnSlug(event.target.value.toLowerCase())}
          />
        </FormRow>
        <Button type="submit" className="mt-1 w-full" disabled={busy}>
          {created ? t('cloud.new.open') : t('cloud.new.submit')}
        </Button>
        {signedIn && <BackToConsole />}
      </form>
    </AuthLayout>
  );
}

// For a developer who already has applications: back to them.
function BackToConsole() {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="ghost"
      className="w-full"
      onClick={() => loadConsole(ROUTES.overview)}
    >
      {t('cloud.new.back')}
    </Button>
  );
}

// Any other address of the new-application router: the console, loaded again on an application.
export function LeaveForConsole() {
  useEffect(() => loadConsole(ROUTES.overview), []);
  return <PageFallback />;
}
