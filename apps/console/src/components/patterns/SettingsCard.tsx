import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import type { FormEvent, ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ErrorAlert } from './ErrorAlert';

// A group of settings saved together: a card with its own Save, enabled once something changed.
// Without onSubmit, a card that only shows (a summary, a read-only admin).
export function SettingsCard({
  title,
  description,
  children,
  onSubmit,
  dirty = true,
  pending = false,
  error,
  saved,
  submitLabel,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  onSubmit?: () => void;
  dirty?: boolean;
  pending?: boolean;
  error?: unknown;
  // The last save went through: a short confirmation beside the button.
  saved?: boolean;
  submitLabel?: string;
  // In the header's corner: a switch, a link.
  actions?: ReactNode;
}) {
  const { t } = useI18n();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending && dirty) onSubmit?.();
  };
  const body = (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {actions}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? <ErrorAlert error={error} /> : null}
        {children}
      </CardContent>
      {onSubmit && (
        <CardFooter className="justify-end gap-3 border-t border-border">
          {saved && !dirty && (
            <span className="text-sm text-foreground-secondary" role="status">
              {t('patterns.saved')}
            </span>
          )}
          <Button type="submit" size="sm" disabled={pending || !dirty}>
            {pending ? t('patterns.saving') : (submitLabel ?? t('patterns.save'))}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
  return onSubmit ? <form onSubmit={submit}>{body}</form> : body;
}
