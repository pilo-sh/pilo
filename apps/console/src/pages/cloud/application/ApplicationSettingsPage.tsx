import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { useApplication } from '@/session/session';
import { AccountCard } from '../account/AccountCard';
import { DeleteApplicationDialog } from './DeleteApplicationDialog';

// The open application's own settings in cloud mode (#416), Polar's organization settings: what
// identifies it, then deleting it, its owner's alone. A self-hosted instance has its one
// application and nothing to set here.
export function ApplicationSettingsPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const application = useApplication();
  const [deleting, setDeleting] = useState(false);
  const owner = application.role === 'owner';

  if (!cloud) return <Navigate to={routePath('overview')} replace />;

  return (
    <Page
      width="narrow"
      title={t('cloud.application.title')}
      description={t('cloud.application.lead')}
    >
      <div className="flex flex-col gap-6">
        <AccountCard
          title={t('cloud.application.identifiers.title')}
          lead={t('cloud.application.identifiers.lead')}
        >
          <dl className="flex flex-col gap-4">
            <Identifier label={t('cloud.application.identifiers.name')} value={application.name} />
            <Identifier
              label={t('cloud.application.identifiers.slug')}
              hint={t('cloud.application.identifiers.slugHint')}
              value={application.slug}
              copy
            />
            <Identifier label={t('cloud.application.identifiers.id')} value={application.id} copy />
          </dl>
        </AccountCard>
        <AccountCard
          danger
          title={t('cloud.application.danger.title')}
          lead={t(owner ? 'cloud.application.danger.lead' : 'cloud.application.danger.ownerOnly')}
          submit={owner ? t('cloud.application.danger.delete') : undefined}
          onSubmit={() => setDeleting(true)}
        />
      </div>
      {owner && (
        <DeleteApplicationDialog
          application={application}
          open={deleting}
          onOpenChange={setDeleting}
        />
      )}
    </Page>
  );
}

function Identifier({
  label,
  hint,
  value,
  copy = false,
}: {
  label: string;
  hint?: string;
  value: string;
  copy?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <dt className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-foreground-secondary">{hint}</span>}
      </dt>
      <dd className="flex min-w-0 items-center gap-1 rounded-md border border-border py-1 pr-1 pl-3 sm:w-72">
        <span
          className={
            copy ? 'min-w-0 flex-1 truncate font-mono text-xs' : 'min-w-0 flex-1 truncate text-sm'
          }
          title={value}
        >
          {value}
        </span>
        {copy && (
          <CopyButton
            value={value}
            label={t('patterns.copy')}
            copiedLabel={t('patterns.copied')}
            variant="ghost"
            size="xs"
            className="shrink-0"
          />
        )}
      </dd>
    </div>
  );
}
