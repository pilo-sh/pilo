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

// One part of the account (Vercel-like): its title and what it does, its fields, then a footer
// with what happened and its own button. `danger` marks the last one, deleting the account.
export function AccountCard({
  title,
  lead,
  children,
  status,
  submit,
  pending = false,
  disabled = false,
  danger = false,
  onSubmit,
}: {
  title: string;
  lead: string;
  children?: ReactNode;
  status?: ReactNode;
  submit?: string;
  pending?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onSubmit?: () => void;
}) {
  const { t } = useI18n();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!pending && !disabled) onSubmit?.();
  };
  return (
    <form onSubmit={send} noValidate>
      <Card className={danger ? 'border-destructive/40' : undefined}>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{lead}</CardDescription>
        </CardHeader>
        {children && <CardContent className="flex flex-col gap-5">{children}</CardContent>}
        {submit && (
          <CardFooter className="flex-col items-stretch gap-3 border-t border-border sm:flex-row sm:items-center sm:justify-between">
            <span role="status" className="text-sm text-foreground-secondary">
              {status}
            </span>
            <Button
              type="submit"
              size="sm"
              variant={danger ? 'destructive' : 'default'}
              className="shrink-0 self-end sm:self-auto"
              disabled={pending || disabled}
            >
              {pending ? t('patterns.saving') : submit}
            </Button>
          </CardFooter>
        )}
      </Card>
    </form>
  );
}
