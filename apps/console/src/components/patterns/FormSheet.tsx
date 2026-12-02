import { Button } from '@shadcnstack/react/components/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import type { FormEvent, ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ErrorAlert } from './ErrorAlert';

// Creating or changing one thing: a form in a panel from the right. The page behind stays.
export function FormSheet({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  pending,
  submitDisabled,
  secondaryActions,
  error,
  onSubmit,
  children,
  wide,
  icon,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  pending: boolean;
  // The form can't be sent yet (a warning to resolve first).
  submitDisabled?: boolean;
  // Actions on the footer's left, apart from saving: remove, back.
  secondaryActions?: ReactNode;
  error?: unknown;
  onSubmit: () => void;
  children: ReactNode;
  wide?: boolean;
  // A logo or icon tile before the title (a provider's BrandMark).
  icon?: ReactNode;
}) {
  const { t } = useI18n();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending && !submitDisabled) onSubmit();
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        closeLabel={t('patterns.close')}
        className={wide ? 'w-full sm:max-w-2xl' : 'w-full sm:max-w-md'}
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle className="flex items-center gap-3">
              {icon}
              {title}
            </SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
            {error ? <ErrorAlert error={error} /> : null}
            {children}
          </div>
          <SheetFooter className="flex-row justify-end border-t border-border">
            {secondaryActions ? <div className="mr-auto flex gap-2">{secondaryActions}</div> : null}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('patterns.cancel')}
            </Button>
            <Button type="submit" disabled={pending || submitDisabled}>
              {pending ? t('patterns.saving') : submitLabel}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
