import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shadcnstack/react/components/dialog';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useCreatePortalLink } from './customers.queries';

// A link to the payment provider's customer portal of an organization, made on demand (#519), to
// send to its billing manager. It acts as the customer until it expires, so the dialog says to
// share it only with the organization; it is shown once and never kept.
export function OrganizationPortalLink({
  id,
  label,
  open,
  onOpenChange,
}: {
  id: string;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const portal = useCreatePortalLink(id);
  const unset =
    portal.error instanceof ApiError && portal.error.code === 'BILLING_PORTAL_NOT_CONFIGURED';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) portal.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('customers.organization.portal.title', { name: label })}</DialogTitle>
          <DialogDescription>{t('customers.organization.portal.lead')}</DialogDescription>
        </DialogHeader>
        <Alert variant="warning">
          <ShieldAlert aria-hidden="true" />
          <AlertDescription>{t('customers.organization.portal.warning')}</AlertDescription>
        </Alert>
        {portal.data ? (
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-control border border-border bg-muted px-2.5 py-1.5 font-mono text-xs">
              {portal.data.url}
            </code>
            <CopyButton
              value={portal.data.url}
              label={t('customers.organization.portal.copy')}
              copiedLabel={t('customers.organization.portal.copied')}
              variant="outline"
              size="sm"
            />
          </div>
        ) : null}
        {portal.error ? <ErrorAlert error={portal.error} /> : null}
        {unset && (
          <Button variant="link" className="h-auto w-fit p-0" asChild>
            <Link to={routePath('billingSettings')}>
              {t('customers.organization.portal.setReturn')}
            </Link>
          </Button>
        )}
        <DialogFooter>
          {portal.data ? (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('customers.organization.portal.done')}
            </Button>
          ) : (
            <Button disabled={portal.isPending} onClick={() => portal.mutate()}>
              {t('customers.organization.portal.create')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
