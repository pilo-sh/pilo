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
  error,
  onSubmit,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  pending: boolean;
  error?: unknown;
  onSubmit: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const { t } = useI18n();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending) onSubmit();
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        closeLabel={t('patterns.close')}
        className={wide ? 'w-full sm:max-w-2xl' : 'w-full sm:max-w-md'}
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
            {error ? <ErrorAlert error={error} /> : null}
            {children}
          </div>
          <SheetFooter className="flex-row justify-end border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('patterns.cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t('patterns.saving') : submitLabel}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
