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
import type { CreatedApiKey } from './api-keys.types';

// The key just created, shown once: the admin copies it, says they stored it, then leaves. It does
// not close otherwise (no Escape, no click outside): the secret is never shown again. It stays in
// this dialog's props only, never logged, cached or put in a URL.
export function ApiKeyCreatedDialog({
  apiKey,
  onDone,
}: {
  apiKey: CreatedApiKey | undefined;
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
    <Dialog open={Boolean(apiKey)}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="sm:max-w-lg"
      >
        {apiKey && (
          <>
            <DialogHeader>
              <DialogTitle>{t('apiKeyCreated.title')}</DialogTitle>
              <DialogDescription>
                {t('apiKeyCreated.lead', { name: apiKey.name })}
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-2 rounded-control border border-border bg-muted py-1.5 pr-1.5 pl-3">
              <code className="min-w-0 flex-1 font-mono text-[13px] break-all text-foreground select-all">
                {apiKey.secret}
              </code>
              <CopyButton
                value={apiKey.secret}
                label={t('apiKeyCreated.copy')}
                copiedLabel={t('apiKeyCreated.copied')}
                variant="outline"
                size="sm"
                onCopied={() => setFailed(false)}
                onCopyError={() => setFailed(true)}
              />
            </div>
            {failed && (
              <p role="alert" className="text-xs text-destructive">
                {t('apiKeyCreated.copyFailed')}
              </p>
            )}
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>{t('apiKeyCreated.warning')}</AlertDescription>
            </Alert>
            <div className="flex items-center gap-2.5">
              <Checkbox id="api-key-stored" checked={stored} onCheckedChange={setStored} />
              <label htmlFor="api-key-stored" className="cursor-pointer text-sm">
                {t('apiKeyCreated.stored')}
              </label>
            </div>
            <DialogFooter>
              <Button type="button" disabled={!stored} onClick={done}>
                {t('apiKeyCreated.done')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
