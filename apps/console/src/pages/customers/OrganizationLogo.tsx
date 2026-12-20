import { Button } from '@shadcnstack/react/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { LOGO_MAX_BYTES, LOGO_TYPES } from './customers.constants';
import { useRemoveOrganizationLogo, useUploadOrganizationLogo } from './customers.queries';
import type { OrganizationLogoControl } from './customers.types';

// An organization's logo control (ADR-026): uploads and removals, and what was refused. A file the
// API would refuse (format, size) is refused here first, worded as the API would. The page shows
// the refusal under its header, where a sentence fits.
export function useOrganizationLogo(id: string) {
  const upload = useUploadOrganizationLogo(id);
  const remove = useRemoveOrganizationLogo(id);
  const [refused, setRefused] = useState<string | null>(null);
  const choose = (file: File | undefined) => {
    if (!file) return;
    setRefused(null);
    if (!LOGO_TYPES.includes(file.type)) return setRefused('errors.logoFormatUnsupported');
    if (file.size > LOGO_MAX_BYTES) return setRefused('errors.logoTooLarge');
    upload.mutate(file);
  };
  return { upload, remove, refused, choose };
}

// What the last upload ran into, if anything.
export function OrganizationLogoError({ control }: { control: OrganizationLogoControl }) {
  const { t } = useI18n();
  if (control.refused) {
    return <p className="text-sm text-destructive">{t(control.refused)}</p>;
  }
  return control.upload.error ? <ErrorAlert error={control.upload.error} /> : null;
}

// The organization's tile in its page's header: its logo, else its initials. Whoever may write
// changes or removes it from a menu on the tile.
export function OrganizationLogo({
  id,
  label,
  logoUrl,
  control,
}: {
  id: string;
  label: string;
  logoUrl: string | null;
  control: OrganizationLogoControl;
}) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const input = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState(false);
  const { upload, remove } = control;

  const tile = (
    <EntityAvatar
      seed={id}
      label={label}
      imageUrl={logoUrl}
      shape="square"
      size="lg"
      className="rounded-lg"
    />
  );
  if (!canWrite) return tile;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-auto shrink-0 rounded-lg p-0"
            aria-label={t('customers.organization.logo.menu')}
            disabled={upload.isPending || remove.isPending}
          >
            {tile}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          <DropdownMenuItem onSelect={() => input.current?.click()}>
            <ImageUp aria-hidden="true" />
            {t(logoUrl ? 'customers.organization.logo.change' : 'customers.organization.logo.add')}
          </DropdownMenuItem>
          {logoUrl && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(true)}>
                <Trash2 aria-hidden="true" />
                {t('customers.organization.logo.remove')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept={LOGO_TYPES.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label={t('customers.organization.logo.file')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          control.choose(file);
        }}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={(open) => {
          setRemoving(open);
          if (!open) remove.reset();
        }}
        title={t('customers.organization.logo.removeTitle')}
        description={t('customers.organization.logo.removeLead')}
        confirmLabel={t('customers.organization.logo.remove')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined, { onSuccess: () => setRemoving(false) })}
      />
    </>
  );
}
