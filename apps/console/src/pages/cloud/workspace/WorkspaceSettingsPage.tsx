import { Input } from '@pilo/ui/components/input';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import type { PlatformWorkspace } from '@/platform/platform.types';
import { useApplication } from '@/session/session';
import { AccountCard } from '../account/AccountCard';
import { Identifier } from '../application/Identifier';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { useRenameWorkspace, useWorkspaceOf } from './workspace.queries';

// The open application's workspace in cloud mode: its name, an owner's to change, and what
// identifies it.
export function WorkspaceSettingsPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const application = useApplication();
  const { workspace, isPending, error } = useWorkspaceOf(application.id);

  if (!cloud) return <Navigate to={routePath('overview')} replace />;
  if (isPending) return <PageFallback />;

  return (
    <Page
      width="narrow"
      title={t('cloud.workspace.settings.title')}
      description={t('cloud.workspace.settings.lead')}
    >
      {error || !workspace ? (
        <PlatformFailureAlert error={error ?? new Error('unavailable')} />
      ) : (
        <div className="flex flex-col gap-6">
          <NameCard workspace={workspace} />
          <AccountCard
            title={t('cloud.workspace.settings.identifiers')}
            lead={t('cloud.workspace.settings.identifiersLead')}
          >
            <dl className="flex flex-col gap-4">
              <Identifier label={t('cloud.application.identifiers.id')} value={workspace.id} copy />
            </dl>
          </AccountCard>
        </div>
      )}
    </Page>
  );
}

function NameCard({ workspace }: { workspace: PlatformWorkspace }) {
  const { t } = useI18n();
  const rename = useRenameWorkspace(workspace.id);
  const [name, setName] = useState(workspace.name);
  const owner = workspace.role === 'owner';
  const typed = name.trim();

  return (
    <AccountCard
      title={t('cloud.workspace.settings.name')}
      lead={t(owner ? 'cloud.workspace.settings.nameLead' : 'cloud.workspace.settings.ownerOnly')}
      submit={owner ? t('patterns.save') : undefined}
      status={rename.isSuccess && typed === workspace.name && t('patterns.saved')}
      pending={rename.isPending}
      disabled={!typed || typed === workspace.name}
      onSubmit={() => rename.mutate(typed)}
    >
      <PlatformFailureAlert error={rename.error} />
      <FormRow id="workspace-name" label={t('cloud.workspace.settings.name')}>
        <Input
          id="workspace-name"
          autoComplete="organization"
          required
          readOnly={!owner}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormRow>
    </AccountCard>
  );
}
