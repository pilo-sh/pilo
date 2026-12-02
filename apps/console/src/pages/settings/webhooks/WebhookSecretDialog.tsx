import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shadcnstack/react/components/dialog';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import type { WebhookEndpointWithSecret } from './webhooks.types';

// An endpoint's signing secret, shown once after its creation or a rotation: the admin copies it,
// says they stored it, then leaves. It does not close otherwise (no Escape, no click outside). It
// stays in this dialog's props only, never logged, cached or put in a URL.
export function WebhookSecretDialog({
  endpoint,
  rotated = false,
  onDone,
}: {
  endpoint: WebhookEndpointWithSecret | undefined;
  rotated?: boolean;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [stored, setStored] = useState(false);
  const [failed, setFailed] = useState(false);
  const done = () => {
    setStored(false);
    setFailed(false);
    onDone();
  };
  return (
    <Dialog open={Boolean(endpoint)}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="sm:max-w-lg"
      >
        {endpoint && (
          <>
            <DialogHeader>
              <DialogTitle>
                {t(rotated ? 'webhooks.secret.rotatedTitle' : 'webhooks.secret.createdTitle')}
              </DialogTitle>
              <DialogDescription>{t('webhooks.secret.lead')}</DialogDescription>
            </DialogHeader>
            <p
              className="truncate font-mono text-xs text-foreground-secondary"
              title={endpoint.url}
            >
              {endpoint.url}
            </p>
            <div className="flex items-center gap-2 rounded-control border border-border bg-muted py-1.5 pr-1.5 pl-3">
              <code className="min-w-0 flex-1 font-mono text-[13px] break-all text-foreground select-all">
                {endpoint.secret}
              </code>
              <CopyButton
                value={endpoint.secret}
                label={t('webhooks.secret.copy')}
                copiedLabel={t('webhooks.secret.copied')}
                variant="outline"
                size="sm"
                onCopied={() => setFailed(false)}
                onCopyError={() => setFailed(true)}
              />
            </div>
            {failed && (
              <p role="alert" className="text-xs text-destructive">
                {t('webhooks.secret.copyFailed')}
              </p>
            )}
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>{t('webhooks.secret.warning')}</AlertDescription>
            </Alert>
            <div className="flex items-center gap-2.5">
              <Checkbox id="webhook-secret-stored" checked={stored} onCheckedChange={setStored} />
              <label htmlFor="webhook-secret-stored" className="cursor-pointer text-sm">
                {t('webhooks.secret.stored')}
              </label>
            </div>
            <DialogFooter>
              <Button type="button" disabled={!stored} onClick={done}>
                {t('webhooks.secret.done')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
