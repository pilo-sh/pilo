import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shadcnstack/react/components/alert-dialog';
import { buttonVariants } from '@shadcnstack/react/components/button';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ErrorAlert } from './ErrorAlert';

// An action with an effect that is hard to undo: a confirmation that names the effect.
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  pending,
  confirmDisabled,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  pending: boolean;
  // Until what the dialog asks for is filled in (a typed name, a ticked box).
  confirmDisabled?: boolean;
  error?: unknown;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {error ? <ErrorAlert error={error} /> : null}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('patterns.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: destructive ? 'destructive' : 'default' })}
            disabled={pending || confirmDisabled}
            onClick={(event) => {
              // The dialog closes once the action went through, not on click.
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending ? t('patterns.saving') : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
